# Add project specific ProGuard rules here.
# By default, the flags in this file are appended to flags specified
# in /usr/local/Cellar/android-sdk/24.3.3/tools/proguard/proguard-android.txt
# You can edit the include path and order by changing the proguardFiles
# directive in build.gradle.
#
# For more details, see
#   http://developer.android.com/guide/developing/tools/proguard.html

# Add any project specific keep options here:

# --- Tijori ---
# React Native / Hermes / TurboModules (codegen specs are looked up reflectively by name)
-keep class com.facebook.react.** { *; }
-keep class com.facebook.hermes.** { *; }
-keep class com.facebook.jni.** { *; }
-keep class com.facebook.proguard.annotations.DoNotStrip
-keep @com.facebook.proguard.annotations.DoNotStrip class *
-keepclassmembers class * { @com.facebook.proguard.annotations.DoNotStrip *; }
-keep class app.tijori.** { *; }
# op-sqlite (JNI)
-keep class com.op.sqlite.** { *; }
# react-native-quick-crypto + Nitro (JNI / hybrid objects)
-keep class com.margelo.** { *; }
-keep class com.margelo.nitro.** { *; }
# Reanimated / worklets / gesture handler / screens / svg
-keep class com.swmansion.** { *; }
-keep class com.horcrux.svg.** { *; }
-keep class com.mkuczera.** { *; }
# AndroidX WorkManager (workers instantiated by name)
-keep class * extends androidx.work.ListenableWorker { <init>(...); }
-dontwarn com.facebook.**
-dontwarn com.margelo.**
# Room / WorkManager: R8 full mode (AGP 9) strips no-arg constructors that are only reached by
# reflection. WorkManager's WorkDatabase_Impl is created via Room's reflective factory → crash
# "NoSuchMethodException: WorkDatabase_Impl.<init>" at app start without these.
-keep class * extends androidx.room.RoomDatabase { <init>(); }
-keep class androidx.work.impl.WorkDatabase_Impl { <init>(); }
-keep class * extends androidx.work.InputMerger { <init>(); }
-keep class androidx.startup.InitializationProvider { <init>(); }
-keep class * implements androidx.startup.Initializer { <init>(); }
# ML Kit / CameraX (reflection-created components and the bundled text model)
-keep class com.google.mlkit.** { *; }
-keep class com.google.android.gms.internal.mlkit_vision_text_common.** { *; }
-keep class com.google.android.gms.internal.mlkit_vision_common.** { *; }
-keep class com.google.firebase.components.** { *; }
-keep class * implements com.google.firebase.components.ComponentRegistrar { <init>(); }
-dontwarn com.google.mlkit.**
