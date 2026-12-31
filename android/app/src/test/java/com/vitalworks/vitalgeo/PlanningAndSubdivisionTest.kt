package com.vitalworks.vitalgeo

import com.vitalworks.vitalgeo.planning.AccessMode
import com.vitalworks.vitalgeo.planning.ConnectedSubdivisionPlanner
import com.vitalworks.vitalgeo.planning.ControlTieSnapshot
import com.vitalworks.vitalgeo.planning.ControlVerificationStatus
import com.vitalworks.vitalgeo.planning.CountryPlanningProfile
import com.vitalworks.vitalgeo.planning.ExternalEntrance
import com.vitalworks.vitalgeo.planning.LotAccessStatus
import com.vitalworks.vitalgeo.planning.PlanningCatalogue
import com.vitalworks.vitalgeo.planning.PlanningRule
import com.vitalworks.vitalgeo.planning.RoadSegment
import com.vitalworks.vitalgeo.planning.RuleSeverity
import com.vitalworks.vitalgeo.planning.SurveyControlEntry
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

class PlanningAndSubdivisionTest {
    @Test
    fun catalogueAndProfilesEnforceDraftAndConversionRules() {
        assertEquals(32, PlanningCatalogue.landUseCategories.size)
        assertEquals(12, PlanningCatalogue.roadClasses.size)
        assertEquals(9, PlanningCatalogue.controlDescriptors.size)
        assertEquals(12.192, PlanningCatalogue.toMetres(40.0, "ft")!!, 1e-4)

        val ug = CountryPlanningProfile.ugandaDraft()
        assertFalse(ug.canActivate())
        val testProf = CountryPlanningProfile.testFixture()
        assertTrue(testProf.fixture)
        assertFalse(testProf.canActivate())

        val binding = PlanningRule("R1", "minFrontageM", ">=", 15.0, "m", RuleSeverity.BINDING)
        assertFalse(ug.canOverrideRule(binding, 10.0))
        assertTrue(ug.canOverrideRule(binding, 18.0))
    }

    @Test
    fun surveyControlRegisterEnforcesProvenanceVerticalCorsAndStaleTies() {
        val real = SurveyControlEntry(
            stationId = "sc-1",
            stationCode = "UG-TRIG-101",
            stationType = "SC04",
            authority = "MLHUD DSM",
            aliases = listOf("Primary Markstone KLA-101"),
            ordinate1 = 32.5835,
            ordinate2 = 0.3469,
            horizontalCrs = "EPSG:4326",
            height = 1218.4,
            verificationStatus = ControlVerificationStatus.AUTHORITY_VERIFIED,
            revision = 1,
        )
        assertTrue(real.eligibleForVerifiedHorizontalTie)
        val tie = ControlTieSnapshot(real.stationId, real.stationCode, real.revision, 420.5)
        assertFalse(tie.independentVerificationEstablished)
        assertFalse(tie.isStaleAgainst(real))
        assertTrue(tie.isStaleAgainst(real.copy(revision = 2)))

        val synthetic = real.copy(stationCode = "PM-KMP-01", authority = "Demo Synthetic")
        assertTrue(synthetic.isSynthetic)
        assertFalse(synthetic.eligibleForVerifiedHorizontalTie)

        val cors = real.copy(stationType = "SC08")
        assertFalse(cors.visitableGroundMark)

        val verticalOnly = real.copy(stationType = "SC06", ordinate1 = null, ordinate2 = null, height = 1185.2)
        assertFalse(verticalOnly.eligibleForVerifiedHorizontalTie)
    }

    @Test
    fun illustrativeFixtureAndCommercialDualModeAndAccessDefects() {
        // 140 × 150 m illustrative fixture: 40 plots = 18,600 m² + 2,400 m² roads = 21,000 m²
        val ill = ConnectedSubdivisionPlanner.planMultiSpine(140.0, 150.0, 15.0, 31.0, 8.0, 12.0)
        assertEquals(40, ill.lots.size)
        assertEquals(18600.0, ill.totalLotsAreaM2, 0.5)
        assertEquals(2400.0, ill.roadReserveAreaM2, 0.5)
        assertTrue(ill.reconciled)
        assertTrue(ill.eligibleForBatchCommit)

        // Commercial dual-mode: connected vs disconnected rear service lane
        val commOk = ConnectedSubdivisionPlanner.planCommercialRearServiceLane(80.0, 40.0, 15.0, 6.0, 10.0, disconnectRearLane = false)
        assertTrue(commOk.eligibleForBatchCommit)
        val commBad = ConnectedSubdivisionPlanner.planCommercialRearServiceLane(80.0, 40.0, 15.0, 6.0, 10.0, disconnectRearLane = true)
        assertFalse(commBad.eligibleForBatchCommit)
        assertEquals(LotAccessStatus.CONNECTED_IN_MODEL, commBad.lots.first().modeStatuses[AccessMode.CUSTOMER_VEHICLE])
        assertEquals(LotAccessStatus.DISCONNECTED, commBad.lots.first().modeStatuses[AccessMode.DELIVERY])

        // Grade separation rejects false junction
        val street = RoadSegment("r1", "Local", "RC03", 0.0, 0.0, 100.0, 0.0, 6.0, 5.0, gradeLevel = 0, allowedModes = setOf(AccessMode.CUSTOMER_VEHICLE))
        val overpass = RoadSegment("r2", "Overpass", "RC01", 20.0, -10.0, 20.0, 40.0, 6.0, 5.0, gradeLevel = 1, allowedModes = setOf(AccessMode.CUSTOMER_VEHICLE))
        val ent = ExternalEntrance("e1", 20.0, -10.0, gradeLevel = 1, allowedModes = setOf(AccessMode.CUSTOMER_VEHICLE))
        val (status, _) = ConnectedSubdivisionPlanner.evaluateAccess(10.0, 3.0, 15.0, 20.0, listOf(street, overpass), listOf(ent), listOf(AccessMode.CUSTOMER_VEHICLE), 10.0)
        assertEquals(LotAccessStatus.DISCONNECTED, status)
    }

    @Test
    fun benchmark1000LotsRunsFastAndReconciles() {
        val res = ConnectedSubdivisionPlanner.run1000LotBenchmark()
        assertEquals(1000, res.lots.size)
        assertEquals(1000, res.connectedCount)
        assertTrue(res.reconciled)
        assertTrue("1,000-lot benchmark should finish under 3000 ms (actual ${res.computeMs} ms)", res.computeMs < 3000L)
    }
}
