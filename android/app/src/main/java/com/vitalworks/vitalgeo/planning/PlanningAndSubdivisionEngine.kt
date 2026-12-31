package com.vitalworks.vitalgeo.planning

import kotlin.math.abs
import kotlin.math.floor
import kotlin.math.hypot
import kotlin.math.max
import kotlin.math.min
import kotlin.math.roundToInt

/**
 * Markstone v3.3 — Portable Android Planning Settings, Survey Control Register,
 * Connected-Graph Road Access & Multi-Objective Subdivision Engine.
 * Mirrors Web (`planningSettings.ts`, `surveyControlRegister.ts`, `landSubdivisionEngine.ts`)
 * and iOS (`PlanningEngine.swift`) for deterministic cross-platform parity.
 */
object PlanningCatalogue {
    const val METRES_PER_FOOT = 0.3048

    val landUseCategories: List<Pair<String, String>> = listOf(
        "LU01" to "Residential",
        "LU02" to "Commercial and retail",
        "LU03" to "Mixed use",
        "LU04" to "Offices",
        "LU05" to "Markets",
        "LU06" to "Hospitality and tourism",
        "LU07" to "Industrial and manufacturing",
        "LU08" to "Warehousing and logistics",
        "LU09" to "Agriculture and livestock",
        "LU10" to "Aquaculture",
        "LU11" to "Forestry",
        "LU12" to "Mining and extraction",
        "LU13" to "Education",
        "LU14" to "Health",
        "LU15" to "Government and civic",
        "LU16" to "Community and religious",
        "LU17" to "Cultural and heritage",
        "LU18" to "Recreation and sport",
        "LU19" to "Public open space",
        "LU20" to "Transport and corridors",
        "LU21" to "Utilities and infrastructure",
        "LU22" to "Waste management",
        "LU23" to "Cemeteries",
        "LU24" to "Water bodies",
        "LU25" to "Wetlands",
        "LU26" to "Conservation",
        "LU27" to "Hazard areas",
        "LU28" to "Special planning zones",
        "LU29" to "Vacant",
        "LU30" to "Reserved",
        "LU31" to "Unclassified",
        "LU32" to "Custom",
    )

    val roadClasses: List<Pair<String, String>> = listOf(
        "RC01" to "Arterial",
        "RC02" to "Collector",
        "RC03" to "Local street",
        "RC04" to "Access road",
        "RC05" to "Private or shared drive",
        "RC06" to "Service road",
        "RC07" to "Commercial rear or side service lane",
        "RC08" to "Industrial freight route",
        "RC09" to "Emergency route",
        "RC10" to "Farm track",
        "RC11" to "Pedestrian path",
        "RC12" to "Cycle route",
    )

    val controlDescriptors: List<Pair<String, String>> = listOf(
        "SC01" to "Horizontal control",
        "SC02" to "Vertical control",
        "SC03" to "Combined control",
        "SC04" to "Triangulation station",
        "SC05" to "Traverse station",
        "SC06" to "Benchmark",
        "SC07" to "GNSS reference station",
        "SC08" to "CORS",
        "SC09" to "Project control",
    )

    fun toMetres(value: Double?, unit: String): Double? {
        if (value == null || !value.isFinite()) return null
        return when (unit) {
            "ft" -> value * METRES_PER_FOOT
            "ft2" -> value * METRES_PER_FOOT * METRES_PER_FOOT
            "mm" -> value / 1000.0
            else -> value
        }
    }
}

enum class RuleState { DRAFT, REVIEWED, ACTIVE, SUPERSEDED, WITHDRAWN }
enum class RuleSeverity { BINDING, ADVISORY, ASSUMPTION }

data class PlanningRule(
    val id: String,
    val parameter: String,
    val operator: String,
    val value: Double?,
    val unit: String,
    val severity: RuleSeverity = RuleSeverity.ASSUMPTION,
    val zoneCode: String? = null,
    val effectiveTo: String? = null,
)

data class CountryPlanningProfile(
    val profileId: String,
    val version: Int,
    val label: String,
    val countryCode: String?,
    val fixture: Boolean,
    val status: RuleState,
    val allowActivation: Boolean,
    val displayUnit: String,
    val rules: List<PlanningRule>,
) {
    companion object {
        fun ugandaDraft() = CountryPlanningProfile(
            profileId = "UG-draft-01",
            version = 1,
            label = "Uganda",
            countryCode = "UG",
            fixture = false,
            status = RuleState.DRAFT,
            allowActivation = false,
            displayUnit = "m",
            rules = emptyList(),
        )

        fun testFixture() = CountryPlanningProfile(
            profileId = "TEST-draft-01",
            version = 1,
            label = "Fictional QA jurisdiction",
            countryCode = null,
            fixture = true,
            status = RuleState.DRAFT,
            allowActivation = false,
            displayUnit = "ft",
            rules = listOf(
                PlanningRule(
                    id = "TEST-FRONT",
                    parameter = "minimumContiguousFrontage",
                    operator = ">=",
                    value = 40.0,
                    unit = "ft",
                    severity = RuleSeverity.ASSUMPTION,
                )
            ),
        )
    }

    fun canActivate(): Boolean = !fixture && allowActivation

    fun canOverrideRule(base: PlanningRule, proposedValueM: Double): Boolean {
        if (base.severity != RuleSeverity.BINDING) return true
        val baseM = PlanningCatalogue.toMetres(base.value, base.unit) ?: return false
        return when (base.operator) {
            ">=", ">" -> proposedValueM >= baseM - 1e-6
            "<=", "<" -> proposedValueM <= baseM + 1e-6
            else -> abs(proposedValueM - baseM) <= 1e-6
        }
    }
}

enum class ControlVerificationStatus { UNVERIFIED, FIELD_OBSERVED, AUTHORITY_VERIFIED, SYNTHETIC_SAMPLE, WITHDRAWN }

data class SurveyControlEntry(
    val stationId: String,
    val stationCode: String,
    val stationType: String, // SC01..SC09
    val authority: String?,
    val aliases: List<String> = emptyList(),
    val ordinate1: Double?,
    val ordinate2: Double?,
    val horizontalCrs: String?,
    val height: Double?,
    val condition: String = "intact",
    val verificationStatus: ControlVerificationStatus = ControlVerificationStatus.UNVERIFIED,
    val revision: Int = 1,
) {
    val visitableGroundMark: Boolean get() = stationType != "SC08"
    val isSynthetic: Boolean
        get() = verificationStatus == ControlVerificationStatus.SYNTHETIC_SAMPLE ||
            listOfNotNull(stationCode, authority).joinToString(" ").lowercase()
                .let { it.contains("synthetic") || it.contains("sample") || it.contains("demo") || it.startsWith("pm-kmp") }

    val eligibleForVerifiedHorizontalTie: Boolean
        get() = !isSynthetic &&
            verificationStatus != ControlVerificationStatus.WITHDRAWN &&
            condition != "destroyed" &&
            ordinate1 != null &&
            ordinate2 != null &&
            horizontalCrs?.uppercase() in setOf("EPSG:4326", "WGS84", "WGS 84")
}

data class ControlTieSnapshot(
    val stationId: String,
    val stationCode: String,
    val stationCoordinateRevision: Int,
    val distanceM: Double,
    val independentVerificationEstablished: Boolean = false,
) {
    fun isStaleAgainst(current: SurveyControlEntry): Boolean =
        current.revision != stationCoordinateRevision ||
            current.verificationStatus == ControlVerificationStatus.WITHDRAWN ||
            current.condition == "destroyed"
}

enum class AccessMode { CUSTOMER_VEHICLE, PEDESTRIAN, DELIVERY, WASTE_COLLECTION, EMERGENCY, FREIGHT, AGRICULTURAL }
enum class LotAccessStatus { CONNECTED_IN_MODEL, ACCESS_UNVERIFIED, INSUFFICIENT_FRONTAGE, DISCONNECTED, BLOCKED }

data class RoadSegment(
    val id: String,
    val label: String,
    val roadClassCode: String,
    val x1: Double,
    val y1: Double,
    val x2: Double,
    val y2: Double,
    val reserveWidthM: Double,
    val carriagewayWidthM: Double,
    val gradeLevel: Int = 0,
    val oneWay: Boolean = false,
    val directEntryAllowed: Boolean = true,
    val allowedModes: Set<AccessMode>,
    val documentaryVerified: Boolean = true,
    val blocked: Boolean = false,
)

data class ExternalEntrance(
    val id: String,
    val x: Double,
    val y: Double,
    val gradeLevel: Int = 0,
    val allowedModes: Set<AccessMode>,
    val permitted: Boolean = true,
    val documentaryVerified: Boolean = true,
)

data class LocalRectLot(
    val id: String,
    val label: String,
    val x: Double,
    val y: Double,
    val w: Double,
    val h: Double,
    val status: LotAccessStatus,
    val contiguousFrontageM: Double,
    val modeStatuses: Map<AccessMode, LotAccessStatus>,
) {
    val areaM2: Double get() = w * h
}

data class SubdivisionAlternativeResult(
    val strategy: String,
    val label: String,
    val recommended: Boolean,
    val eligibleForBatchCommit: Boolean,
    val grossAreaM2: Double,
    val roadReserveAreaM2: Double,
    val totalLotsAreaM2: Double,
    val residualAreaM2: Double,
    val reconciliationDeltaM2: Double,
    val reconciled: Boolean,
    val lots: List<LocalRectLot>,
    val connectedCount: Int,
    val failedCount: Int,
    val computeMs: Long,
)

object ConnectedSubdivisionPlanner {
    private const val POINT_TOL = 0.05

    private fun pointToSegDist(px: Double, py: Double, x1: Double, y1: Double, x2: Double, y2: Double): Double {
        val dx = x2 - x1
        val dy = y2 - y1
        val l2 = dx * dx + dy * dy
        if (l2 < 1e-9) return hypot(px - x1, py - y1)
        val t = max(0.0, min(1.0, ((px - x1) * dx + (py - y1) * dy) / l2))
        return hypot(px - (x1 + t * dx), py - (y1 + t * dy))
    }

    private fun intersectsAtGrade(a: RoadSegment, b: RoadSegment): Boolean {
        if (a.gradeLevel != b.gradeLevel) return false
        val tol = max(a.reserveWidthM, b.reserveWidthM) * 0.55 + 0.25
        return pointToSegDist(a.x1, a.y1, b.x1, b.y1, b.x2, b.y2) <= tol ||
            pointToSegDist(a.x2, a.y2, b.x1, b.y1, b.x2, b.y2) <= tol ||
            pointToSegDist(b.x1, b.y1, a.x1, a.y1, a.x2, a.y2) <= tol ||
            pointToSegDist(b.x2, b.y2, a.x1, a.y1, a.x2, a.y2) <= tol
    }

    fun contiguousFrontageM(lx: Double, ly: Double, lw: Double, lh: Double, road: RoadSegment): Double {
        val rx = road.x2 - road.x1
        val ry = road.y2 - road.y1
        val rLen = hypot(rx, ry)
        if (rLen < 1e-4) return 0.0
        val ux = rx / rLen
        val uy = ry / rLen
        val halfR = road.reserveWidthM / 2.0 + 0.35

        val edges = listOf(
            listOf(lx, ly, lx + lw, ly),
            listOf(lx + lw, ly, lx + lw, ly + lh),
            listOf(lx + lw, ly + lh, lx, ly + lh),
            listOf(lx, ly + lh, lx, ly),
        )
        var best = 0.0
        for (e in edges) {
            val ex = e[2] - e[0]
            val ey = e[3] - e[1]
            val eLen = hypot(ex, ey)
            if (eLen <= POINT_TOL) continue
            val dot = abs((ex * ux + ey * uy) / eLen)
            if (dot < 0.96) continue
            val p1 = abs((e[0] - road.x1) * -uy + (e[1] - road.y1) * ux)
            val p2 = abs((e[2] - road.x1) * -uy + (e[3] - road.y1) * ux)
            if (p1 > halfR || p2 > halfR) continue
            val t1 = (e[0] - road.x1) * ux + (e[1] - road.y1) * uy
            val t2 = (e[2] - road.x1) * ux + (e[3] - road.y1) * uy
            val lo = max(0.0, min(t1, t2))
            val hi = min(rLen, max(t1, t2))
            if (hi - lo > POINT_TOL) best = max(best, hi - lo)
        }
        return if (best <= POINT_TOL) 0.0 else best
    }

    fun evaluateAccess(
        lx: Double,
        ly: Double,
        lw: Double,
        lh: Double,
        roads: List<RoadSegment>,
        entrances: List<ExternalEntrance>,
        requiredModes: List<AccessMode>,
        minFrontageM: Double,
    ): Pair<LotAccessStatus, Map<AccessMode, LotAccessStatus>> {
        val adj = HashMap<String, MutableList<String>>()
        for (r in roads) adj[r.id] = mutableListOf()
        for (i in roads.indices) {
            for (j in i + 1 until roads.size) {
                if (intersectsAtGrade(roads[i], roads[j])) {
                    adj[roads[i].id]!!.add(roads[j].id)
                    adj[roads[j].id]!!.add(roads[i].id)
                }
            }
        }
        val byId = roads.associateBy { it.id }
        val modeMap = LinkedHashMap<AccessMode, LotAccessStatus>()

        for (mode in requiredModes) {
            val minW = when (mode) {
                AccessMode.PEDESTRIAN -> 1.2
                AccessMode.DELIVERY, AccessMode.FREIGHT -> 3.5
                else -> 3.0
            }
            val abutting = roads.mapNotNull { r ->
                val f = contiguousFrontageM(lx, ly, lw, lh, r)
                if (f > POINT_TOL && mode in r.allowedModes) r to f else null
            }.maxByOrNull { it.second }

            if (abutting == null) {
                modeMap[mode] = LotAccessStatus.DISCONNECTED
                continue
            }
            val (start, frontage) = abutting
            if (!start.directEntryAllowed || start.blocked) {
                modeMap[mode] = LotAccessStatus.BLOCKED
                continue
            }
            if (start.oneWay && (adj[start.id]?.size ?: 0) < 1) {
                modeMap[mode] = LotAccessStatus.BLOCKED
                continue
            }
            if (frontage + 1e-4 < minFrontageM) {
                modeMap[mode] = LotAccessStatus.INSUFFICIENT_FRONTAGE
                continue
            }

            // BFS to permitted external entrance
            val queue = ArrayDeque<String>()
            val visited = HashSet<String>()
            queue.add(start.id)
            visited.add(start.id)
            var matched: ExternalEntrance? = null
            var unpermittedHit = false
            while (queue.isNotEmpty() && matched == null) {
                val cid = queue.removeFirst()
                val seg = byId[cid] ?: continue
                if (seg.blocked || seg.carriagewayWidthM + 1e-4 < minW) continue
                for (ent in entrances) {
                    if (ent.gradeLevel != seg.gradeLevel || mode !in ent.allowedModes) continue
                    if (pointToSegDist(ent.x, ent.y, seg.x1, seg.y1, seg.x2, seg.y2) <= seg.reserveWidthM + 1.0) {
                        if (!ent.permitted) {
                            unpermittedHit = true
                        } else {
                            matched = ent
                            break
                        }
                    }
                }
                if (matched != null) break
                for (nid in adj[cid].orEmpty()) {
                    if (nid in visited) continue
                    val nseg = byId[nid] ?: continue
                    if (mode in nseg.allowedModes && !nseg.blocked && nseg.carriagewayWidthM + 1e-4 >= minW) {
                        visited.add(nid)
                        queue.add(nid)
                    }
                }
            }

            modeMap[mode] = when {
                matched == null -> if (unpermittedHit) LotAccessStatus.BLOCKED else LotAccessStatus.DISCONNECTED
                matched.documentaryVerified && start.documentaryVerified -> LotAccessStatus.CONNECTED_IN_MODEL
                else -> LotAccessStatus.ACCESS_UNVERIFIED
            }
        }

        val rank = mapOf(
            LotAccessStatus.CONNECTED_IN_MODEL to 0,
            LotAccessStatus.ACCESS_UNVERIFIED to 1,
            LotAccessStatus.INSUFFICIENT_FRONTAGE to 2,
            LotAccessStatus.DISCONNECTED to 3,
            LotAccessStatus.BLOCKED to 4,
        )
        val worst = modeMap.values.maxByOrNull { rank[it] ?: 0 } ?: LotAccessStatus.DISCONNECTED
        return worst to modeMap
    }

    fun planMultiSpine(
        extentW: Double,
        extentH: Double,
        lotW: Double,
        lotD: Double,
        roadW: Double,
        minFrontageM: Double,
        entrancesPermitted: Boolean = true,
        cancelled: () -> Boolean = { false },
    ): SubdivisionAlternativeResult {
        val t0 = System.nanoTime()
        val bandPitch = 2.0 * lotD + roadW
        val spineCount = max(1, min(20, (extentW / bandPitch).roundToInt()))
        val bandW = (extentW - spineCount * roadW) / (spineCount * 2.0)
        val rows = max(1, floor(extentH / lotW).toInt())
        val rowStep = extentH / rows
        val allModes = setOf(
            AccessMode.CUSTOMER_VEHICLE,
            AccessMode.PEDESTRIAN,
            AccessMode.DELIVERY,
            AccessMode.WASTE_COLLECTION,
            AccessMode.EMERGENCY,
        )
        val roads = mutableListOf<RoadSegment>()
        val entrances = mutableListOf<ExternalEntrance>()
        var roadArea = 0.0
        for (s in 0 until spineCount) {
            val leftStart = s * (2.0 * bandW + roadW)
            val cx = leftStart + bandW + roadW / 2.0
            roads += RoadSegment("spine-$s", "Access Road ${s + 1}", "RC04", cx, 0.0, cx, extentH, roadW, roadW * 0.75, allowedModes = allModes)
            entrances += ExternalEntrance("ent-$s", cx, 0.0, allowedModes = allModes, permitted = entrancesPermitted)
            roadArea += roadW * extentH
        }
        val lots = mutableListOf<LocalRectLot>()
        var seq = 1
        for (s in 0 until spineCount) {
            if (cancelled()) break
            val leftStart = s * (2.0 * bandW + roadW)
            val rightStart = leftStart + bandW + roadW
            for (r in 0 until rows) {
                val y = r * rowStep
                for (bx in listOf(leftStart, rightStart)) {
                    val (st, modeMap) = evaluateAccess(bx, y, bandW, rowStep, roads, entrances, listOf(AccessMode.CUSTOMER_VEHICLE, AccessMode.PEDESTRIAN, AccessMode.EMERGENCY), minFrontageM)
                    val f = roads.maxOfOrNull { contiguousFrontageM(bx, y, bandW, rowStep, it) } ?: 0.0
                    lots += LocalRectLot("lot-$seq", "Plot ${seq++}", bx, y, bandW, rowStep, st, f, modeMap)
                }
            }
        }
        val gross = extentW * extentH
        val lotsArea = lots.sumOf { it.areaM2 }
        val delta = abs(gross - (roadArea + lotsArea))
        val reconciled = delta <= max(0.5, gross * 0.002)
        val connected = lots.count { it.status == LotAccessStatus.CONNECTED_IN_MODEL }
        val failed = lots.size - connected
        val eligible = reconciled && entrancesPermitted && failed == 0 && lots.isNotEmpty()
        return SubdivisionAlternativeResult(
            strategy = "multi-spine",
            label = "Multiple Parallel Access Roads",
            recommended = eligible,
            eligibleForBatchCommit = eligible,
            grossAreaM2 = gross,
            roadReserveAreaM2 = roadArea,
            totalLotsAreaM2 = lotsArea,
            residualAreaM2 = 0.0,
            reconciliationDeltaM2 = delta,
            reconciled = reconciled,
            lots = lots,
            connectedCount = connected,
            failedCount = failed,
            computeMs = (System.nanoTime() - t0) / 1_000_000L,
        )
    }

    fun planCommercialRearServiceLane(
        extentW: Double,
        extentH: Double,
        lotW: Double,
        serviceLaneW: Double,
        minFrontageM: Double,
        disconnectRearLane: Boolean = false,
    ): SubdivisionAlternativeResult {
        val t0 = System.nanoTime()
        val rearY = extentH - serviceLaneW / 2.0
        val spurW = if (disconnectRearLane) 0.0 else serviceLaneW
        val plotH = max(1.0, extentH - serviceLaneW)
        val plotW = max(1.0, extentW - spurW)

        val roads = mutableListOf(
            RoadSegment("ext-front", "Customer Frontage Street", "RC03", 0.0, 0.0, extentW, 0.0, 0.4, 6.0, allowedModes = setOf(AccessMode.CUSTOMER_VEHICLE, AccessMode.PEDESTRIAN, AccessMode.EMERGENCY)),
            RoadSegment("rear-rc07", "Rear Commercial Service Lane", "RC07", spurW, rearY, extentW, rearY, serviceLaneW, serviceLaneW * 0.8, allowedModes = setOf(AccessMode.DELIVERY, AccessMode.WASTE_COLLECTION, AccessMode.EMERGENCY)),
        )
        val entrances = mutableListOf(
            ExternalEntrance("ent-cust", extentW / 2.0, 0.0, allowedModes = setOf(AccessMode.CUSTOMER_VEHICLE, AccessMode.PEDESTRIAN, AccessMode.EMERGENCY)),
        )
        val roadArea: Double
        if (!disconnectRearLane) {
            roads += RoadSegment("spur-rc07", "West Service Connector", "RC07", spurW / 2.0, 0.0, spurW / 2.0, rearY, spurW, spurW * 0.8, allowedModes = setOf(AccessMode.DELIVERY, AccessMode.WASTE_COLLECTION, AccessMode.EMERGENCY))
            entrances += ExternalEntrance("ent-serv", spurW / 2.0, 0.0, allowedModes = setOf(AccessMode.DELIVERY, AccessMode.WASTE_COLLECTION, AccessMode.EMERGENCY))
            roadArea = extentW * serviceLaneW + spurW * plotH
        } else {
            roadArea = extentW * serviceLaneW
        }

        val cols = max(1, floor(plotW / lotW).toInt())
        val actualW = plotW / cols
        val modes = listOf(AccessMode.CUSTOMER_VEHICLE, AccessMode.PEDESTRIAN, AccessMode.DELIVERY, AccessMode.WASTE_COLLECTION, AccessMode.EMERGENCY)
        val lots = (0 until cols).map { c ->
            val bx = spurW + c * actualW
            val (st, modeMap) = evaluateAccess(bx, 0.0, actualW, plotH, roads, entrances, modes, minFrontageM)
            val f = roads.maxOfOrNull { contiguousFrontageM(bx, 0.0, actualW, plotH, it) } ?: 0.0
            LocalRectLot("comm-${c + 1}", "Commercial Plot ${c + 1}", bx, 0.0, actualW, plotH, st, f, modeMap)
        }
        val gross = extentW * extentH
        val lotsArea = lots.sumOf { it.areaM2 }
        val delta = abs(gross - (roadArea + lotsArea))
        val reconciled = delta <= max(0.5, gross * 0.002)
        val connected = lots.count { it.status == LotAccessStatus.CONNECTED_IN_MODEL }
        val failed = lots.size - connected
        val eligible = reconciled && failed == 0
        return SubdivisionAlternativeResult(
            strategy = "commercial-rear-lane",
            label = "Commercial Frontage + Rear Service Lane",
            recommended = eligible,
            eligibleForBatchCommit = eligible,
            grossAreaM2 = gross,
            roadReserveAreaM2 = roadArea,
            totalLotsAreaM2 = lotsArea,
            residualAreaM2 = 0.0,
            reconciliationDeltaM2 = delta,
            reconciled = reconciled,
            lots = lots,
            connectedCount = connected,
            failedCount = failed,
            computeMs = (System.nanoTime() - t0) / 1_000_000L,
        )
    }

    fun run1000LotBenchmark(): SubdivisionAlternativeResult {
        val lotW = 50.0 * PlanningCatalogue.METRES_PER_FOOT
        val lotD = 100.0 * PlanningCatalogue.METRES_PER_FOOT
        val roadW = 8.0
        val totalW = 20.0 * (2.0 * lotD + roadW)
        val totalH = 25.0 * lotW
        return planMultiSpine(totalW, totalH, lotW, lotD, roadW, minFrontageM = 12.0)
    }
}
