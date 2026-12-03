package com.pauperinfo.metagame

import org.springframework.web.bind.annotation.GetMapping
import org.springframework.web.bind.annotation.RequestMapping
import org.springframework.web.bind.annotation.RestController

@RestController
@RequestMapping("/metagame")
class MetagameController(private val metagameService: MetagameService) {

    // Archetype breakdown of recorded tournaments (representation + match record).
    @GetMapping("/tournament")
    fun tournament(): List<ArchetypeMetagameRow> = metagameService.tournamentMetagame()

    // Archetype breakdown of recorded casual matches (representation + match record).
    @GetMapping("/casual")
    fun casual(): List<ArchetypeMetagameRow> = metagameService.casualMetagame()
}
