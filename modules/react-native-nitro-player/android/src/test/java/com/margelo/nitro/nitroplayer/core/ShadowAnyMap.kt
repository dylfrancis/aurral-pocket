package com.margelo.nitro.nitroplayer.core

import com.margelo.nitro.core.AnyMap
import org.robolectric.annotation.Implementation
import org.robolectric.annotation.Implements
import org.robolectric.shadow.api.Shadow

/** Nitro's AnyMap keeps its values in C++, which the JVM doesn't have: here they're a plain map. */
@Implements(value = AnyMap::class, isInAndroidSdk = false)
class ShadowAnyMap {
    var values: Map<String, Any?> = emptyMap()

    @Implementation
    fun toHashMap(): HashMap<String, Any?> = HashMap(values)
}

internal fun anyMapOf(values: Map<String, Any?>): AnyMap = AnyMap().also { Shadow.extract<ShadowAnyMap>(it).values = values }
