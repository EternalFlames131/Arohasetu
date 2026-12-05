package com.arohasetu.app.core

import android.Manifest
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.net.Uri
import android.os.Build
import android.telephony.SmsManager
import androidx.core.content.ContextCompat
import java.text.SimpleDateFormat
import java.util.Date
import java.util.Locale

/**
 * Option B: Direct Cellular Calling & Offline SMS Emergency Dispatcher.
 * Works 100% OFFLINE via cellular SIM (no mobile internet or cloud server required).
 * Safety rule: Public 108/112 emergency helplines ALWAYS require an explicit tap
 * and open the native dialer (ACTION_DIAL) so automated tests never trigger false dispatches.
 */
object EmergencyDispatchManager {
    private const val PREFS_NAME = "arohasetu_emergency_prefs"
    private const val KEY_FAMILY_PHONE = "family_phone"
    private const val KEY_BACKUP_PHONE = "backup_phone"
    private const val KEY_HOSPITAL_PHONE = "hospital_phone"
    private const val KEY_AUTO_SMS = "auto_sms_enabled"
    private const val KEY_DIRECT_CALL = "direct_call_enabled"
    private const val KEY_SENT_ALERT_IDS = "sent_alert_ids"

    data class Config(
        val familyPhone: String = "",
        val backupPhone: String = "",
        val hospitalPhone: String = "",
        val autoSmsEnabled: Boolean = false,
        val directCallEnabled: Boolean = false
    )

    data class DispatchResult(
        val ok: Boolean,
        val channel: String,
        val target: String,
        val summary: String
    )

    private val recentLogs = mutableListOf<String>()

    fun loadConfig(ctx: Context): Config {
        val sp = ctx.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)
        return Config(
            familyPhone = sp.getString(KEY_FAMILY_PHONE, "") ?: "",
            backupPhone = sp.getString(KEY_BACKUP_PHONE, "") ?: "",
            hospitalPhone = sp.getString(KEY_HOSPITAL_PHONE, "") ?: "",
            autoSmsEnabled = sp.getBoolean(KEY_AUTO_SMS, false),
            directCallEnabled = sp.getBoolean(KEY_DIRECT_CALL, false)
        )
    }

    fun saveConfig(ctx: Context, cfg: Config) {
        ctx.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE).edit()
            .putString(KEY_FAMILY_PHONE, cfg.familyPhone.trim())
            .putString(KEY_BACKUP_PHONE, cfg.backupPhone.trim())
            .putString(KEY_HOSPITAL_PHONE, cfg.hospitalPhone.trim())
            .putBoolean(KEY_AUTO_SMS, cfg.autoSmsEnabled)
            .putBoolean(KEY_DIRECT_CALL, cfg.directCallEnabled)
            .apply()
    }

    fun extractDialableNumber(raw: String): String {
        val cleaned = raw.trim()
        // If string contains labelled text like "Ward A nurse — +91 98300 13001", extract number token
        val match = Regex("""\+?\d[\d\s\-]{2,}\d|\b\d{3,5}\b""").find(cleaned)
        val token = match?.value ?: cleaned
        return token.replace(Regex("""[^\d+]"""), "")
    }

    fun isPublicHelpline(number: String): Boolean {
        val digits = number.replace(Regex("""[^\d]"""), "")
        return digits == "108" || digits == "112" || digits == "100" || digits == "102" ||
            digits.endsWith("91108") || digits.endsWith("91112")
    }

    fun resolveStepNumber(ctx: Context, stepLabel: String, defaultRaw: String): String {
        val cfg = loadConfig(ctx)
        val lower = stepLabel.lowercase(Locale.ROOT)
        return when {
            "family" in lower && cfg.familyPhone.isNotBlank() -> cfg.familyPhone
            ("backup" in lower || "doctor" in lower) && cfg.backupPhone.isNotBlank() -> cfg.backupPhone
            ("hospital" in lower || "ward" in lower) && cfg.hospitalPhone.isNotBlank() -> cfg.hospitalPhone
            else -> extractDialableNumber(defaultRaw).ifBlank { defaultRaw }
        }
    }

    fun hasSmsPermission(ctx: Context): Boolean =
        ContextCompat.checkSelfPermission(ctx, Manifest.permission.SEND_SMS) == PackageManager.PERMISSION_GRANTED

    fun hasCallPermission(ctx: Context): Boolean =
        ContextCompat.checkSelfPermission(ctx, Manifest.permission.CALL_PHONE) == PackageManager.PERMISSION_GRANTED

    fun dialPhone(ctx: Context, rawNumber: String, preferDirectCall: Boolean): DispatchResult {
        val number = extractDialableNumber(rawNumber)
        if (number.isBlank()) {
            return DispatchResult(false, "CALL", rawNumber, "No valid phone number set.")
        }
        val useDirectCall = preferDirectCall && !isPublicHelpline(number) && hasCallPermission(ctx)
        val action = if (useDirectCall) Intent.ACTION_CALL else Intent.ACTION_DIAL
        return try {
            val intent = Intent(action, Uri.parse("tel:$number")).apply {
                addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
            }
            ctx.startActivity(intent)
            val modeText = if (useDirectCall) "Direct Call Placed" else "Phone Dialer Opened"
            appendLog("$modeText -> $number")
            DispatchResult(true, "CALL", number, "$modeText ($number)")
        } catch (e: Exception) {
            DispatchResult(false, "CALL", number, "Dial failed: ${e.message ?: "No telephony app"}")
        }
    }

    fun openSmsComposer(ctx: Context, rawNumber: String, body: String): DispatchResult {
        val number = extractDialableNumber(rawNumber)
        if (number.isBlank()) {
            return DispatchResult(false, "SMS_UI", rawNumber, "No valid phone number set.")
        }
        return try {
            val intent = Intent(Intent.ACTION_SENDTO, Uri.parse("smsto:$number")).apply {
                putExtra("sms_body", body)
                addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
            }
            ctx.startActivity(intent)
            appendLog("SMS Composer Opened -> $number")
            DispatchResult(true, "SMS_UI", number, "SMS app opened with pre-filled emergency report ($number)")
        } catch (e: Exception) {
            DispatchResult(false, "SMS_UI", number, "Could not open SMS app: ${e.message ?: "No SMS app"}")
        }
    }

    fun sendSmsDirect(ctx: Context, rawNumber: String, body: String): DispatchResult {
        val number = extractDialableNumber(rawNumber)
        if (number.isBlank()) {
            return DispatchResult(false, "SMS_AUTO", rawNumber, "Enter a phone number first.")
        }
        if (isPublicHelpline(number)) {
            return openSmsComposer(ctx, number, body)
        }
        if (!hasSmsPermission(ctx)) {
            return openSmsComposer(ctx, number, body)
        }
        return try {
            val smsManager: SmsManager? = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
                ctx.getSystemService(SmsManager::class.java)
            } else {
                @Suppress("DEPRECATION")
                SmsManager.getDefault()
            }
            if (smsManager == null) {
                return openSmsComposer(ctx, number, body)
            }
            val parts = smsManager.divideMessage(body)
            if (parts.size > 1) {
                smsManager.sendMultipartTextMessage(number, null, parts, null, null)
            } else {
                smsManager.sendTextMessage(number, null, body, null, null)
            }
            appendLog("Offline Cellular SMS sent -> $number")
            DispatchResult(true, "SMS_AUTO", number, "Offline SMS sent via cellular SIM to $number")
        } catch (e: Exception) {
            appendLog("SMS fallback to composer ($number): ${e.message}")
            openSmsComposer(ctx, number, body)
        }
    }

    fun buildEmergencyMessage(
        patientName: String,
        address: String,
        trigger: String,
        hr: String,
        spo2: String,
        bp: String
    ): String {
        val ts = SimpleDateFormat("HH:mm", Locale.getDefault()).format(Date())
        return "[AROHASETU EMERGENCY $ts] Patient: $patientName ($address). " +
            "Trigger: $trigger. Live Vitals: HR $hr bpm, SpO2 $spo2%, BP $bp mmHg. Immediate check requested."
    }

    fun checkAndAutoSend(
        ctx: Context,
        alerts: List<AlertEngine.Alert>,
        patientById: Map<String, Patient>,
        vitalsSummary: (Patient) -> Triple<String, String, String>
    ): List<DispatchResult> {
        val cfg = loadConfig(ctx)
        if (!cfg.autoSmsEnabled || !hasSmsPermission(ctx)) return emptyList()
        if (cfg.familyPhone.isBlank() && cfg.backupPhone.isBlank()) return emptyList()

        val sp = ctx.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)
        val sentSet = (sp.getStringSet(KEY_SENT_ALERT_IDS, emptySet()) ?: emptySet()).toMutableSet()
        val results = mutableListOf<DispatchResult>()

        val criticalAlert = alerts.firstOrNull { it.status.equals("danger", ignoreCase = true) }
            ?: return emptyList()

        if (sentSet.contains(criticalAlert.id)) return emptyList()

        val p = patientById[criticalAlert.patientId]
        val (hr, spo2, bp) = if (p != null) vitalsSummary(p) else Triple("--", "--", "--/--")
        val msg = buildEmergencyMessage(
            patientName = criticalAlert.patientName,
            address = p?.address ?: DemoData.REGION,
            trigger = criticalAlert.message,
            hr = hr,
            spo2 = spo2,
            bp = bp
        )

        val recipients = listOf(cfg.familyPhone, cfg.backupPhone)
            .map { extractDialableNumber(it) }
            .filter { it.isNotBlank() && !isPublicHelpline(it) }
            .distinct()

        for (num in recipients) {
            results.add(sendSmsDirect(ctx, num, msg))
        }

        sentSet.add(criticalAlert.id)
        if (sentSet.size > 40) {
            val trimmed = sentSet.toList().takeLast(25).toSet()
            sp.edit().putStringSet(KEY_SENT_ALERT_IDS, trimmed).apply()
        } else {
            sp.edit().putStringSet(KEY_SENT_ALERT_IDS, sentSet).apply()
        }
        return results
    }

    fun getLogs(): List<String> = recentLogs.toList()

    private fun appendLog(entry: String) {
        val ts = SimpleDateFormat("HH:mm:ss", Locale.getDefault()).format(Date())
        recentLogs.add(0, "[$ts] $entry")
        if (recentLogs.size > 12) recentLogs.removeAt(recentLogs.lastIndex)
    }
}
