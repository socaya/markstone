// swift-tools-version: 5.9
import PackageDescription

let package = Package(
  name: "Markstone",
  platforms: [.iOS(.v17), .macOS(.v13)],
  products: [.library(name: "SurveyCore", targets: ["SurveyCore"])],
  targets: [
    .target(name: "CGeodesic"),
    .target(name: "SurveyCore", dependencies: ["CGeodesic"]),
    .testTarget(name: "SurveyCoreTests", dependencies: ["SurveyCore"]),
  ]
)
