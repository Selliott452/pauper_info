package com.pauperinfo.controllers

import com.pauperinfo.archetype.ArchetypeDetail
import com.pauperinfo.archetype.ArchetypeQueryService
import com.pauperinfo.archetype.ArchetypeMatchupWeight
import com.pauperinfo.archetype.ArchetypeSummary
import org.springframework.http.ResponseEntity
import org.springframework.web.bind.annotation.GetMapping
import org.springframework.web.bind.annotation.PathVariable
import org.springframework.web.bind.annotation.RequestMapping
import org.springframework.web.bind.annotation.RequestParam
import org.springframework.web.bind.annotation.RestController

@RestController
@RequestMapping("/archetypes")
class ArchetypeController(private val archetypeQueryService: ArchetypeQueryService) {

    @GetMapping
    fun list(): List<ArchetypeSummary> = archetypeQueryService.list()

    @GetMapping("/{name}")
    fun detail(@PathVariable name: String): ResponseEntity<ArchetypeDetail> {
        val detail = archetypeQueryService.get(name)
        return if (detail != null) ResponseEntity.ok(detail) else ResponseEntity.notFound().build()
    }

    // Per-opponent matchups for an archetype from one source (tournament/casual).
    @GetMapping("/{name}/matchups")
    fun matchups(
        @PathVariable name: String,
        @RequestParam(defaultValue = "tournament") source: String,
    ): List<ArchetypeMatchupWeight> = archetypeQueryService.matchupsFor(name, source)
}
