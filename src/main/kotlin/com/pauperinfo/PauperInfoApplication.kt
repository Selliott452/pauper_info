package com.pauperinfo

import org.springframework.boot.autoconfigure.SpringBootApplication
import org.springframework.boot.runApplication

@SpringBootApplication
class PauperInfoApplication

fun main(args: Array<String>) {
    runApplication<PauperInfoApplication>(*args)
}
