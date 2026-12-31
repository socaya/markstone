package com.vitalworks.vitalgeo.markstone

import com.vitalworks.vitalgeo.field.Position
import java.util.UUID

/**
 * Primary Markstone — an officially registered reference station a surveyor can
 * cite as a tie point for a boundary. Modelled after the web `SurveyPointRecord`
 * (src/types/parcel.ts) narrowed to the fields the Android field app needs.
 *
 * Immutable so the repository/ViewModel can snapshot safely.
 */
data class Markstone(
    val id: String = UUID.randomUUID().toString(),
    val code: String,
    val name: String,
    val authority: String = "",
    val position: Position,
    val elevationMetres: Double? = null,
    val status: MarkstoneStatus = MarkstoneStatus.OBSERVED,
    val notes: String = "",
    val createdAtUtcMillis: Long = System.currentTimeMillis(),
    val updatedAtUtcMillis: Long = createdAtUtcMillis,
) {
    init {
        require(code.isNotBlank()) { "Markstone code must not be blank" }
        require(name.isNotBlank()) { "Markstone name must not be blank" }
    }
}

enum class MarkstoneStatus(val label: String) {
    OBSERVED("Observed"),
    VERIFIED("Verified"),
    STAKED("Staked"),
    DAMAGED("Damaged");

    companion object {
        fun fromLabelOrDefault(raw: String?): MarkstoneStatus =
            entries.firstOrNull { it.label.equals(raw, ignoreCase = true) || it.name == raw }
                ?: OBSERVED
    }
}
