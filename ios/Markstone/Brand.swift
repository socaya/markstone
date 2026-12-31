import SwiftUI

enum BrandFont {
  static func heading(_ size: CGFloat = 22, relativeTo style: Font.TextStyle = .title2) -> Font {
    .custom("Manrope-Bold", size: size, relativeTo: style)
  }

  static func body(_ size: CGFloat = 15, relativeTo style: Font.TextStyle = .body) -> Font {
    .custom("Inter-Regular", size: size, relativeTo: style)
  }

  static func bodyBold(_ size: CGFloat = 15, relativeTo style: Font.TextStyle = .headline) -> Font {
    .custom("Inter-Bold", size: size, relativeTo: style)
  }

  static func mono(_ size: CGFloat = 15, relativeTo style: Font.TextStyle = .body) -> Font {
    .custom("DMMono-Regular", size: size, relativeTo: style).monospacedDigit()
  }
}

enum MarkstoneLogoLayout {
  case primary, compact, symbol
}

enum MarkstoneLogoTreatment {
  case colour, reverse
}

/// Renders supplied Markstone outlined SVG masters with original rendering intent.
struct MarkstoneLogo: View {
  let layout: MarkstoneLogoLayout
  let treatment: MarkstoneLogoTreatment
  var height: CGFloat = 26
  var accessibilityLabelText: String? = nil

  private var assetName: String {
    switch (layout, treatment) {
    case (.primary, .colour): return "MarkstonePrimaryColour"
    case (.primary, .reverse): return "MarkstonePrimaryReverse"
    case (.compact, .colour): return "MarkstoneCompactColour"
    case (.compact, .reverse): return "MarkstoneCompactReverse"
    case (.symbol, .colour): return "MarkstoneSymbolColour"
    case (.symbol, .reverse): return "MarkstoneSymbolReverse"
    }
  }

  var body: some View {
    Group {
      if let label = accessibilityLabelText {
        Image(assetName)
          .renderingMode(.original)
          .resizable()
          .scaledToFit()
          .frame(height: height)
          .accessibilityLabel(label)
      } else {
        Image(assetName)
          .renderingMode(.original)
          .resizable()
          .scaledToFit()
          .frame(height: height)
          .accessibilityHidden(true)
      }
    }
  }
}

/// Primary filled action button: Safety orange (#FF6500) fill, Charcoal ink (#191F24) label,
/// and high-contrast actionEdge outline (ink in light mode, white in dark mode).
struct MarkstoneActionStyle: ButtonStyle {
  @Environment(\.isEnabled) private var enabled
  var cornerRadius: CGFloat = 12

  func makeBody(configuration: Configuration) -> some View {
    configuration.label
      .font(BrandFont.bodyBold(15, relativeTo: .headline))
      .frame(maxWidth: .infinity, minHeight: 48)
      .foregroundStyle(enabled ? MSBrand.onAction : MSBrand.onDisabled)
      .background(
        enabled ? (configuration.isPressed ? MSBrand.pressed : MSBrand.action) : MSBrand.disabled,
        in: RoundedRectangle(cornerRadius: cornerRadius)
      )
      .overlay(
        RoundedRectangle(cornerRadius: cornerRadius)
          .stroke(enabled ? MSBrand.actionEdge : MSBrand.divider, lineWidth: 1)
      )
  }
}

enum AppearanceOption: String, CaseIterable, Identifiable {
  case system = "System"
  case light = "Light"
  case dark = "Dark"
  var id: String { rawValue }

  var preferredScheme: ColorScheme? {
    switch self {
    case .system: return nil
    case .light: return .light
    case .dark: return .dark
    }
  }
}
