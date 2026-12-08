# ShazamKit reads its catalog answers into its own classes by reflection (Gson
# behind Retrofit) and calls into libsigx over JNI, so R8 must keep the names.
-keep class com.shazam.shazamkit.** { *; }
-keep interface com.shazam.shazamkit.** { *; }
-dontwarn com.shazam.shazamkit.**
