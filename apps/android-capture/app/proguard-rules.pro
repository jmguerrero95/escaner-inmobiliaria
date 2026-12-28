# Keep kotlinx.serialization runtime & generated serializers
-keepattributes *Annotation*, InnerClasses
-dontnote kotlinx.serialization.AnnotationsKt
-keepclassmembers class kotlinx.serialization.json.** {
    *** Companion;
}
-keepclasseswithmembers class kotlinx.serialization.json.** {
    kotlinx.serialization.KSerializer serializer(...);
}
-keep,includedescriptorclasses class com.inmo3d.capture.data.api.**$$serializer { *; }
-keep,includedescriptorclasses class com.inmo3d.capture.domain.capture.**$$serializer { *; }
-keepclassmembers class com.inmo3d.capture.data.api.** {
    *** Companion;
}
-keepclassmembers class com.inmo3d.capture.domain.capture.** {
    *** Companion;
}

# ARCore reflection hooks
-keep class com.google.ar.core.** { *; }
-dontwarn com.google.ar.core.**

# OkHttp
-dontwarn okhttp3.**
-dontwarn okio.**
