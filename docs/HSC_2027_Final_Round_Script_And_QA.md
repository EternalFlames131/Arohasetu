# Youth Tech Challenge 2027 (Hack for Social Cause) — Final Round Script & Q&A Prep

- **Date & Time:** 7 December 2026, 9:30 AM (Online Mode — Microsoft Teams)
- **Format:** **6 Minutes Presentation** (2m30s Video + 3m30s Live Speaking by 2 Members) + **10 Minutes Q&A**
- **Live Demo Link to Keep Open:** `https://arohasetu.vercel.app` (Demo login: `asharma@demo.in` / `wardnurse@demo.in`, password `demo123`)

---

## Microsoft Teams Quick Checklist (Do at 9:15 AM)
1. **Share Screen → Toggle ON "Include computer sound"** BEFORE playing the 2m30s video.
2. Mute both microphones while the video plays so there is zero echo.
3. Keep **`https://arohasetu.vercel.app`** already logged in on a browser tab for Member 2's live walkthrough right after the video.
4. If the 3rd teammate is absent, **never apologize or waste time**—just say *"Our two-member presenting team today will walk you through Arohasetu."*

---

## PART 1: 6-Minute Presentation Script (2 Members + 2m30s Video)

### 0:00 – 0:50 (50 sec) · Member 1 (Samrat) — Hook, Social Problem & Video Intro
> "Good morning respected judges and Prof. Muthukumar Karuppan. I am **Samrat Dasgupta**, and with my teammate **[Teammate Name]**, we are presenting **Arohasetu** — *a Personal Nurse for Every Family*.
>
> Across India — and especially in geographically isolated regions like my home in the **Andaman & Nicobar Islands** — millions of elderly parents live alone while their children work away. At the same time, in small-town and rural hospitals, **one night nurse often watches 30 to 50 beds**.
>
> Emergencies like sudden falls, missed medicines, or silent oxygen drops happen without warning. By the time someone notices, the golden hour is lost.
>
> Let's play a **2-and-a-half-minute overview** of how Arohasetu solves this."

*(Share screen with computer audio ON → Play 2m30s video → Mute mics)*

---

### 0:50 – 3:20 (2 min 30 sec) · Explanatory Video Plays
*(No speaking — let the video run cleanly. Have `https://arohasetu.vercel.app` ready on the next tab.)*

---

### 3:20 – 4:45 (1 min 25 sec) · Member 2 (Teammate) — Live Prototype Walkthrough
*(Switch to `https://arohasetu.vercel.app` Dashboard)*

> "Thank you. What you just saw is not just slides — **this is our live working system** running right now on **`arohasetu.vercel.app`**, alongside our **offline-ready native Android app**.
>
> Here on the **Home Monitor**, you can see live vitals—Heart Rate, SpO2, Blood Pressure, Temperature, and Glucose—alongside three real clinical intelligence upgrades:
> 1. **Personal Baselines** — comparing readings against *this patient's own normal*, not generic cutoffs.
> 2. **20-Minute Trend Tracking** — catching rising BP or dropping oxygen before it hits critical danger.
> 3. **A Hospital-Style Early Warning Score (0–15)** fused with overdue medicines and room activity.
>
> *(Click **Camera Zones** tab)*
> On our **Camera Zones** tab, we built **Hybrid Privacy Mode**: on-device fall and zone AI stays active with **zero video ever recorded or stored**, while external live streaming sleeps in **Privacy Standby** until an alert wakes it.
>
> *(Click **Virtual Ward** tab or **Review Escalation** button)*
> And in **Virtual Ward** mode, nurses at hospitals like **GB Pant Hospital, Port Blair** see every bed sorted by risk, with a **Review Escalation** dialog before dispatching **108 / 112** with GPS and ABHA context."

---

### 4:45 – 6:00 (1 min 15 sec) · Member 1 (Samrat) — Honesty, Impact, Cost & Close
> "Let's be 100% transparent as engineers and social innovators:
> - In this hackathon prototype, **wearable vitals and 108/SMS telecom calls are safely simulated**.
> - However, our **rules engine, Early Warning Score, 20-minute trends, medication tracker, per-user login isolation, Hybrid Privacy mode, and YOLO fall detection** are **100% real working logic** — verified across **23 false-positive lab scenarios** with **100% pass rate**.
>
> Crucially, Arohasetu is **human-in-the-loop** — it assists families and doctors, never replaces a clinician.
>
> Why is this practical for India? It runs on **existing room cameras, affordable wearables, 5 Indian languages, and offline Android with SMS fallback** — designed for low-cost family subscriptions and per-bed Virtual Ward hospital plans.
>
> **Arohasetu: Notice sooner, care better.** Thank you — we are ready for your questions."

---

## PART 2: 10-Minute Q&A Prep (Likely Judge Questions & Crisp Answers)

### Q1. "What is real in your prototype and what is simulated?"
**Best Answer (Member 1 or 2):**
> "To keep the demo safe and hardware-independent, **raw wearable vital streams and actual 108/SMS phone call placement are simulated**. Everything else is **real working code**: scrypt login & data isolation, clinical thresholds with 2-reading confirmation, Personal Baselines, 20-minute trends, 0–15 Early Warning Score, Context Fusion, medication persistence, Hybrid Privacy camera mode, and our YOLO11-Pose fall detection engine."

### Q2. "Can your system really predict a stroke or heart attack 30 minutes before it happens?"
**Best Answer (Member 1 — Shows Scientific Maturity!):**
> "No wearable can ethically promise exact-minute stroke prediction from surface vitals alone — we never make that claim. What Arohasetu **does** is **Early Deterioration Detection**: by tracking *Personal Baselines*, *20-minute trends*, *Early Warning Score*, and *missed medicines* together, it flags rising risk 15–60 minutes earlier than static threshold alarms and alerts a human doctor or caregiver."

### Q3. "Why would a family allow a camera inside an elderly parent's bedroom? Isn't that a privacy risk?"
**Best Answer (Member 2):**
> "Privacy is our #1 design rule. First, our edge AI extracts only 17 stick-figure keypoints in memory and **discards the video frame in milliseconds — zero video is recorded or sent to the cloud**. Second, our **Hybrid Privacy Mode** keeps external streaming **asleep in Privacy Standby** whenever vitals and room activity are normal. Third, we have a **Restroom / Transit Privacy button** that turns the camera off while the wearable alone guards the patient."

### Q4. "What if the patient has a fall, but their heart rate and oxygen are still normal? Won't the camera miss it if it's sleeping?"
**Best Answer (Member 2):**
> "Great question — that is exactly why we use **Hybrid Privacy** instead of turning the camera completely off. The **local on-device fall AI stays awake** with zero video saved, so a normal-vital fall is still caught immediately and wakes the alert/stream."

### Q5. "How do you avoid false alarms (like bending to pick up slippers or sitting down fast)?"
**Best Answer (Member 2):**
> "Two ways: First, vitals require **2 consecutive abnormal readings** before escalating, plus **Personal Baselines** so a naturally high-BP patient isn't constantly flagged. Second, our YOLO fall engine checks posture angle, downward velocity, and immobility duration — tested across **23 real-life scenarios** (sitting, kneeling, picking up objects, lighting changes, pets) with **0 false alarms**."

### Q6. "Andaman & Nicobar and rural villages have poor internet and power cuts. How does this work there?"
**Best Answer (Member 1):**
> "We built an **offline-first native Android app** where all vital rules, medication reminders, and camera zone logic run locally without internet. When connectivity is weak, alerts fall back to **low-bandwidth SMS** rather than needing continuous high-speed video streaming."

### Q7. "How much will this cost for a normal Indian family or small clinic?"
**Best Answer (Member 1):**
> "Because our software works with **existing CCTV/webcams and everyday affordable smartwatches/bands**, families don't have to buy expensive proprietary hospital machines. Our model is an **affordable monthly family subscription** for home care and a **low per-bed Virtual Ward SaaS fee** for hospitals."

### Q8. "Are you claiming this is a medical device? What about legal liability if an alert fails?"
**Best Answer (Member 1):**
> "No — Arohasetu is explicitly a **human-in-the-loop safety and decision-support tool**, not a standalone medical device. That is why we include a **Review Escalation** confirmation step for caregivers/nurses before dispatching 108/112, and clear safety disclaimers throughout the app."

### Q9. "Who is on your team and why are there two of you today?"
**Best Answer (Member 1):**
> "Our 3rd teammate couldn't join this morning's slot due to unavoidable reasons, so the two of us—covering both the social/clinical workflow and the technical architecture—are presenting today and can answer every question across the product."

### Q10. "What is your roadmap after this competition?"
**Best Answer (Member 1 or 2):**
> "Three clear steps: (1) Connect real Bluetooth Low Energy (BLE) medical sensors & 1-lead ECG/HRV wearables, (2) Integrate live Twilio/WhatsApp & 108/ABHA APIs, and (3) Run a supervised pilot in **Port Blair** with local families and **GB Pant Hospital's Virtual Ward**."

---

## Rapid Role Split Summary
| Role | Who | Owns |
|---|---|---|
| **Member 1 (Samrat)** | Opening (0:00–0:50) + Closing (4:45–6:00) | Social problem, A&N context, Honesty, Cost/Impact, Legal/Privacy/Offline Q&A |
| **Member 2 (Teammate)** | Live Demo Walkthrough (3:20–4:45) | Live Web/Android Demo, EWS/Trends/Baselines, YOLO Fall & False-Positive Lab Q&A |
