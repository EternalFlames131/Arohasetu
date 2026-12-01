package com.arohasetu.app.core

// Ported 1:1 from prototype/rules.js — REAL clinical-style thresholds (REAL logic).
object RulesEngine {
    private data class Rule(val lo: Double, val hi: Double, val dangerLo: Double? = null,
                            val dangerHi: Double? = null, val cautionLo: Double? = null,
                            val cautionHi: Double? = null, val spo2Danger: Double? = null)

    private val RULES = mapOf(
        "hr" to Rule(60.0, 100.0, cautionLo = 50.0, cautionHi = 120.0),
        "spo2" to Rule(95.0, 200.0, spo2Danger = 90.0),
        "sbp" to Rule(90.0, 140.0, cautionHi = 160.0),
        "dbp" to Rule(60.0, 90.0, cautionHi = 100.0),
        "temp" to Rule(36.0, 37.5, cautionHi = 38.5),
        "glucose" to Rule(70.0, 140.0, cautionLo = 70.0, cautionHi = 180.0)
    )

    fun statusFor(metric: String, value: Double): String {
        val r = RULES[metric] ?: return "normal"
        if (metric == "spo2") {
            return when {
                value < r.spo2Danger!! -> "danger"
                value < r.lo -> "caution"
                else -> "normal"
            }
        }
        val low = value < r.lo
        val high = value > r.hi
        if (low) {
            return if (r.cautionLo != null && value >= r.cautionLo) "caution" else "danger"
        }
        if (high) {
            return if (r.cautionHi != null && value <= r.cautionHi) "caution" else "danger"
        }
        return "normal"
    }

    fun bloodPressureStatus(sbp: Double, dbp: Double): String {
        val s = statusFor("sbp", sbp)
        val d = statusFor("dbp", dbp)
        return when {
            s == "danger" || d == "danger" -> "danger"
            s == "caution" || d == "caution" -> "caution"
            else -> "normal"
        }
    }

    fun report(patientId: String, patientName: String, v: VitalSet): Map<String, Any> = mapOf(
        "patientId" to patientId,
        "patientName" to patientName,
        "hr" to mapOf("value" to v.hr, "status" to statusFor("hr", v.hr.toDouble())),
        "spo2" to mapOf("value" to v.spo2, "status" to statusFor("spo2", v.spo2.toDouble())),
        "sbp" to mapOf("value" to v.sbp, "status" to statusFor("sbp", v.sbp.toDouble())),
        "dbp" to mapOf("value" to v.dbp, "status" to statusFor("dbp", v.dbp.toDouble())),
        "bp" to bloodPressureStatus(v.sbp.toDouble(), v.dbp.toDouble()),
        "temp" to mapOf("value" to v.temp, "status" to statusFor("temp", v.temp)),
        "glucose" to mapOf("value" to v.glucose, "status" to statusFor("glucose", v.glucose.toDouble()))
    )

    fun dangerLabels(report: Map<String, Any>): List<String> {
        val labels = mutableListOf<String>()
        for (m in listOf("hr", "spo2", "bp", "temp", "glucose")) {
            val s = report[m]
            val status = if (s is Map<*, *>) {
                val v = s["status"]
                if (v is String) v else "normal"
            } else s
            if (status == "danger") {
                labels.add(if (m == "bp") "Blood Pressure" else m.uppercase())
            }
        }
        return labels
    }

    data class BaselineDeviationResult(val flags: List<String>, val significant: Boolean)
    data class TrendResult(val summary: String, val flags: List<String>, val trending: Boolean)
    data class EarlyWarningResult(val score: Int, val maxScore: Int, val level: String, val label: String)
    data class ContextFusionResult(val level: String, val headline: String, val reasons: List<String>)

    fun baselineDeviation(condition: String, v: VitalSet): BaselineDeviationResult {
        val base = VitalSimulator.BASELINES[condition] ?: VitalSimulator.BASELINES["healthy"]!!
        val dHr = v.hr - base[0].toInt()
        val dSpo2 = v.spo2 - base[1].toInt()
        val dSbp = v.sbp - base[2].toInt()
        val dTemp = kotlin.math.round((v.temp - base[4]) * 10.0) / 10.0
        val dGlu = v.glucose - base[5].toInt()
        val flags = mutableListOf<String>()
        if (kotlin.math.abs(dHr) >= 22) flags.add("HR ${if (dHr > 0) "+" else ""}$dHr bpm vs personal baseline")
        if (dSpo2 <= -3) flags.add("SpO2 $dSpo2% vs personal baseline")
        if (kotlin.math.abs(dSbp) >= 20) flags.add("BP ${if (dSbp > 0) "+" else ""}$dSbp mmHg vs personal baseline")
        if (kotlin.math.abs(dTemp) >= 1.0) flags.add("Temp ${if (dTemp > 0) "+" else ""}$dTemp°C vs personal baseline")
        if (kotlin.math.abs(dGlu) >= 45) flags.add("Glucose ${if (dGlu > 0) "+" else ""}$dGlu vs personal baseline")
        return BaselineDeviationResult(flags, flags.isNotEmpty())
    }

    fun computeVitalTrends(patientId: String, condition: String, nowMs: Long = System.currentTimeMillis()): TrendResult {
        val prev = VitalSimulator.generateVitals(patientId, condition, nowMs - 20 * 60_000L).vitals
        val curr = VitalSimulator.generateVitals(patientId, condition, nowMs).vitals
        val dHr = curr.hr - prev.hr
        val dSpo2 = curr.spo2 - prev.spo2
        val dSbp = curr.sbp - prev.sbp
        val dTemp = kotlin.math.round((curr.temp - prev.temp) * 10.0) / 10.0
        val dGlu = curr.glucose - prev.glucose
        val flags = mutableListOf<String>()
        if (dHr >= 18) flags.add("Rising HR (+$dHr bpm / 20m)")
        else if (dHr <= -18) flags.add("Dropping HR ($dHr bpm / 20m)")
        if (dSpo2 <= -3) flags.add("Dropping SpO2 ($dSpo2% / 20m)")
        if (dSbp >= 16) flags.add("Rising BP (+$dSbp mmHg / 20m)")
        else if (dSbp <= -16) flags.add("Dropping BP ($dSbp mmHg / 20m)")
        if (dTemp >= 0.7) flags.add("Rising Temp (+$dTemp°C / 20m)")
        if (kotlin.math.abs(dGlu) >= 35) flags.add("${if (dGlu > 0) "Rising" else "Dropping"} Glucose (${if (dGlu > 0) "+" else ""}$dGlu / 20m)")
        val summary = if (flags.isNotEmpty()) flags[0] else "Stable over 20m"
        return TrendResult(summary, flags, flags.isNotEmpty())
    }

    fun computeEarlyWarningScore(condition: String, v: VitalSet, trends: TrendResult): EarlyWarningResult {
        val hrScore = when {
            v.hr <= 40 || v.hr >= 131 -> 3
            v.hr >= 111 -> 2
            v.hr <= 50 || v.hr >= 91 -> 1
            else -> 0
        }
        val spo2Score = when {
            v.spo2 <= 91 -> 3
            v.spo2 <= 93 -> 2
            v.spo2 <= 95 -> 1
            else -> 0
        }
        val bpScore = when {
            v.sbp <= 90 || v.sbp >= 180 -> 3
            v.sbp <= 100 || v.sbp >= 160 -> 2
            v.sbp <= 110 || v.sbp >= 145 -> 1
            else -> 0
        }
        val tempScore = when {
            v.temp <= 35.0 || v.temp >= 39.1 -> 2
            v.temp <= 36.0 || v.temp >= 38.1 -> 1
            else -> 0
        }
        val gluScore = when {
            v.glucose < 65 || v.glucose >= 240 -> 2
            v.glucose < 70 || v.glucose >= 180 -> 1
            else -> 0
        }
        val trendBonus = if (trends.trending) 1 else 0
        val devBonus = if (baselineDeviation(condition, v).significant) 1 else 0
        val score = minOf(15, hrScore + spo2Score + bpScore + tempScore + gluScore + trendBonus + devBonus)
        val (level, label) = when {
            score >= 6 -> "high" to "High Risk — Urgent Review"
            score >= 3 -> "medium" to "Medium Risk — Early Watch"
            else -> "low" to "Low Risk"
        }
        return EarlyWarningResult(score, 15, level, label)
    }

    fun computeContextFusion(
        patientName: String,
        condition: String,
        v: VitalSet,
        ews: EarlyWarningResult,
        trends: TrendResult,
        missedMedNames: List<String>,
        recentCamEvents: List<CameraZoneEngine.CamEvent>
    ): ContextFusionResult {
        val dev = baselineDeviation(condition, v)
        val reasons = mutableListOf<String>()
        reasons.addAll(dev.flags.take(2))
        reasons.addAll(trends.flags.take(2))
        if (missedMedNames.isNotEmpty()) {
            reasons.add("${missedMedNames.size} scheduled medicine(s) overdue (${missedMedNames[0]})")
        }
        if (recentCamEvents.isNotEmpty()) {
            reasons.add("Camera zone: ${recentCamEvents[0].kind.replace('_', ' ')}")
        }
        val level = when {
            ews.level == "high" || recentCamEvents.any { it.severity == "danger" } -> "critical"
            ews.level == "medium" || (dev.significant && missedMedNames.isNotEmpty()) -> "high"
            reasons.isNotEmpty() -> "moderate"
            else -> "low"
        }
        val headline = if (reasons.isNotEmpty()) {
            reasons.take(3).joinToString(" • ")
        } else {
            "All vitals within ${patientName.split(" ").firstOrNull() ?: patientName}'s personal normal range"
        }
        return ContextFusionResult(level, headline, reasons)
    }
}
