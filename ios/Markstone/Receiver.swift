import Combine
import CoreLocation
import Foundation

@MainActor
final class Receiver: NSObject, ObservableObject, CLLocationManagerDelegate {
  @Published private(set) var active = false
  @Published private(set) var status = ""
  @Published private(set) var fix: Reading?
  @Published private(set) var ready = false
  private var manager: CLLocationManager?
  private var capture = Capture()
  private var started = Date()
  private var timer: AnyCancellable?
  private var uptime: Double { ProcessInfo.processInfo.systemUptime }

  func start(limit: Double) {
    stop()
    let location = CLLocationManager()
    manager = location
    capture.limit = limit
    started = Date()
    active = true
    status = "Waiting for location access"
    location.desiredAccuracy = kCLLocationAccuracyBest
    location.delegate = self
    if location.authorizationStatus == .notDetermined {
      location.requestWhenInUseAuthorization()
    } else {
      locationManagerDidChangeAuthorization(location)
    }
  }

  func stop(_ reason: String = "") {
    timer = nil
    manager?.stopUpdatingLocation()
    manager?.delegate = nil
    manager = nil
    active = false
    invalidate(reason)
  }
  private func invalidate(_ reason: String) {
    capture.clear(reason)
    ready = false
    fix = nil
    status = reason
  }

  func locationManagerDidChangeAuthorization(_ manager: CLLocationManager) {
    guard manager === self.manager, manager.authorizationStatus != .notDetermined else { return }
    guard [.authorizedAlways, .authorizedWhenInUse].contains(manager.authorizationStatus),
      manager.accuracyAuthorization == .fullAccuracy
    else {
      stop("Allow precise location in Settings, or use Draw or Enter.")
      return
    }
    invalidate("Waiting for GPS")
    started = Date()
    manager.startUpdatingLocation()
    timer = Timer.publish(every: 0.5, on: .main, in: .common).autoconnect().sink { [weak self] _ in
      guard let self, let last = self.fix, !last.fresh(at: self.uptime) else { return }
      self.invalidate("Signal lost · wait for GPS")
    }
  }

  func locationManager(_ manager: CLLocationManager, didUpdateLocations locations: [CLLocation]) {
    guard manager === self.manager, active, manager.accuracyAuthorization == .fullAccuracy else {
      return
    }
    for location in locations where location.timestamp >= started {
      let p = location.coordinate
      let reading = Reading(
        point: Coordinate(lat: p.latitude, lon: p.longitude),
        radius: location.horizontalAccuracy, timestamp: location.timestamp.timeIntervalSince1970,
        received: uptime, ageOnReceipt: -location.timestamp.timeIntervalSinceNow,
        simulated: location.sourceInformation?.isSimulatedBySoftware,
        accessory: location.sourceInformation?.isProducedByAccessory,
        altitude: location.verticalAccuracy >= 0 ? location.altitude : nil)
      capture.add(reading)
      fix = capture.readings.last
      ready = capture.ready(at: uptime) != nil
      status = capture.message
    }
  }
  func locationManager(_ manager: CLLocationManager, didFailWithError error: Error) {
    guard manager === self.manager else { return }
    if (error as? CLError)?.code == .locationUnknown {
      invalidate("Looking for a signal")
    } else {
      stop("Location unavailable. Check Settings and retry.")
    }
  }
  func take() -> Vertex? {
    guard active, manager?.accuracyAuthorization == .fullAccuracy,
      let point = capture.ready(at: uptime)
    else {
      invalidate("Waiting for fresh readings")
      return nil
    }
    started = Date()
    invalidate("Move to the next marker")
    return point
  }
}
