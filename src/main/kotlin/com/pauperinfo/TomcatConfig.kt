package com.pauperinfo

import org.springframework.boot.tomcat.servlet.TomcatServletWebServerFactory
import org.springframework.boot.web.server.WebServerFactoryCustomizer
import org.springframework.context.annotation.Configuration

/**
 * Allows encoded slashes (%2F) in request paths so an archetype name containing
 * "/" survives being passed to /archetypes/{name}. Archetype names are free text
 * typed by the user, so nothing stops one containing a slash.
 */
@Configuration
class TomcatConfig : WebServerFactoryCustomizer<TomcatServletWebServerFactory> {

    override fun customize(factory: TomcatServletWebServerFactory) {
        factory.addConnectorCustomizers({ connector ->
            connector.encodedSolidusHandling = "passthrough"
        })
    }
}
