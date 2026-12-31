# Markstone Android — R8/ProGuard rules for release builds.
#
# Scope: keep enough of the geodesy + JSON-serialisable domain model so
# release optimisation doesn't strip reflectively-accessed fields. Library
# rules are kept minimal — add specific keeps when a release-mode bug is
# traced back to obfuscation rather than keeping half the codebase.

# ---- Kotlin ----
-keep class kotlin.Metadata { *; }
-keepclasseswithmembers class ** {
    @kotlin.Metadata *;
}
-dontwarn kotlin.**
-dontwarn kotlinx.coroutines.**

# ---- GeographicLib (survey geodesy) ----
-keep class net.sf.geographiclib.** { *; }
-dontwarn net.sf.geographiclib.**

# ---- JTS (topology validation) ----
-keep class org.locationtech.jts.** { *; }
-dontwarn org.locationtech.jts.**

# ---- MapLibre Native (map renderer) ----
-keep class org.maplibre.android.** { *; }
-keep class com.mapbox.geojson.** { *; }
-dontwarn org.maplibre.android.**
-dontwarn com.mapbox.**

# ---- org.json (Markstone JSON codec reflectively accesses these) ----
-keep class org.json.** { *; }
-dontwarn org.json.**

# ---- Markstone domain model (serialised to GeoJSON/SQLite) ----
-keep class com.vitalworks.vitalgeo.field.** { *; }
-keep class com.vitalworks.vitalgeo.markstone.** { *; }

# ---- Compose / AndroidX reflection boundaries ----
-keep class androidx.compose.runtime.** { *; }
-keep class androidx.lifecycle.** { *; }
-dontwarn androidx.compose.**
