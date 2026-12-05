"""
tools/build_explainer_video.py
Generates a 2-minute (1920x1080 HD) explainer video for Arohasetu:
- Natural Indian-English neural voiceover via edge-tts
- Clean clinical-grade visual slides + progress bar + diagrams via Pillow
- Encoded & muxed via ffmpeg into video/Arohasetu_2Min_Explainer.mp4
"""

import asyncio
import os
import shutil
import subprocess
import sys
import textwrap
from PIL import Image, ImageDraw, ImageFont
import edge_tts

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), ".."))
VIDEO_DIR = os.path.join(ROOT, "video")
TMP_DIR = os.path.join(VIDEO_DIR, ".build_tmp")
OUT_MP4 = os.path.join(VIDEO_DIR, "Arohasetu_2Min_Explainer.mp4")

WIDTH, HEIGHT = 1920, 1080
FPS = 30
VOICE = "en-IN-PrabhatNeural"

# Palette matching Arohasetu clinical UI
NAVY = (15, 23, 42)        # #0F172A
SLATE_900 = (15, 23, 42)
SLATE_800 = (30, 41, 59)
SLATE_700 = (51, 65, 85)
SLATE_500 = (100, 116, 139)
SLATE_200 = (226, 232, 240)
BG_LIGHT = (248, 250, 252) # #F8FAFC
WHITE = (255, 255, 255)
BLUE = (37, 99, 235)       # #2563EB
BLUE_SOFT = (239, 246, 255)
EMERALD = (16, 185, 129)   # #10B981
EMERALD_SOFT = (236, 253, 245)
AMBER = (217, 119, 6)      # #D97706
AMBER_SOFT = (255, 251, 235)
ROSE = (225, 29, 72)       # #E11D48
ROSE_SOFT = (255, 241, 242)

SCENES = [
    {
        "id": "01_problem",
        "tag": "01 · THE SOCIAL PROBLEM",
        "title": "Silent Emergencies at Home & Understaffed Wards",
        "subtitle": "Why families and rural hospitals need continuous, affordable protection",
        "accent": ROSE,
        "dark": True,
        "bullets": [
            ("Elderly Living Alone", "Millions of seniors live independently while children work in other cities."),
            ("Remote Regions & Islands", "Places like Andaman & Nicobar face long distances to emergency care."),
            ("Missed Warning Signs", "Falls, missed medicines, and vital drops often go unseen until too late."),
        ],
        "narration": (
            "Across India, especially in remote regions like the Andaman and Nicobar Islands, "
            "millions of elderly parents live alone or recover in understaffed hospital wards. "
            "Emergencies like sudden falls, missed medicines, or silent vital drops often go unnoticed "
            "until it is too late."
        ),
    },
    {
        "id": "02_solution",
        "tag": "02 · INTRODUCING AROHASETU",
        "title": "A Personal Nurse for Every Family",
        "subtitle": "Hack for Social Cause 2027 · Notice Sooner, Care Better",
        "accent": BLUE,
        "dark": False,
        "bullets": [
            ("At Home Monitoring", "24/7 peace of mind for families via Web & offline-ready Android app."),
            ("Hospital Virtual Ward", "One nurse-station queue tracks multiple beds by clinical priority."),
            ("Human-in-the-Loop", "Supports families and doctors with clear alerts — never replaces clinicians."),
        ],
        "narration": (
            "Meet Arohasetu — a Personal Nurse for Every Family. "
            "Built for Hack for Social Cause 2027, Arohasetu works both at home and inside hospital Virtual Wards, "
            "turning continuous monitoring into calm, timely action."
        ),
    },
    {
        "id": "03_architecture",
        "tag": "03 · HOW IT WORKS (DUAL-LAYER)",
        "title": "Wearables + Hybrid Privacy Room Camera",
        "subtitle": "Option A Hybrid Privacy: On-device AI always guards; video sleeps until needed",
        "accent": EMERALD,
        "dark": False,
        "bullets": [
            ("Layer 1 · Wearable Vitals", "Tracks Heart Rate, SpO2, Blood Pressure, Temperature, and Blood Glucose."),
            ("Layer 2 · On-Device Fall AI", "YOLO pose & zone AI detects falls and out-of-bed events with zero video saved."),
            ("Privacy Standby Mode", "External video stream stays asleep while normal, and auto-wakes on alert."),
        ],
        "narration": (
            "How does it work? Arohasetu combines two safety layers. "
            "First, wearable sensors track heart rate, oxygen, blood pressure, temperature, and glucose. "
            "Second, our Hybrid Privacy Room Camera runs fall and zone detection locally on-device. "
            "Zero video is recorded or stored, and live streaming stays asleep until an alert wakes it."
        ),
    },
    {
        "id": "04_intelligence",
        "tag": "04 · EARLY WARNING INTELLIGENCE",
        "title": "Smarter Than Static Threshold Alarms",
        "subtitle": "4-part clinical engine catches deterioration early and cuts false alarms",
        "accent": AMBER,
        "dark": False,
        "bullets": [
            ("Personal Baselines", "Compares readings against each patient's own normal range, not generic limits."),
            ("20-Minute Trend Tracking", "Spots rising BP, dropping SpO2, or climbing heart rate before a crisis."),
            ("EWS Score & Context Fusion", "Combines 0–15 Early Warning Score with overdue meds and room movement."),
        ],
        "narration": (
            "Instead of generic alarms, Arohasetu compares vitals against each patient's personal baseline, "
            "tracks 20-minute trends, calculates a hospital-style Early Warning Score from 0 to 15, "
            "and fuses overdue medicines with room movement — catching deterioration early while cutting false alarms."
        ),
    },
    {
        "id": "05_escalation",
        "tag": "05 · AUTONOMOUS EMERGENCY RESPONSE",
        "title": "3-Tier Escalation Ladder & Virtual Ward",
        "subtitle": "Confirmed danger triggers immediate, structured action",
        "accent": ROSE,
        "dark": False,
        "bullets": [
            ("Tier 1 · Family Caregiver", "Instant alert + Review Escalation modal with onset time and vital deltas."),
            ("Tier 2 · Backup Doctor / Nurse", "Auto-escalates if family does not respond within seconds."),
            ("Tier 3 · 108 / 112 Dispatch", "Transfers GPS location, live vitals, and ABHA context to emergency services."),
        ],
        "narration": (
            "When a confirmed danger or fall occurs, Arohasetu triggers a 3-tier escalation ladder: "
            "alerting family first, then a backup doctor, and finally 108 or 112 ambulance dispatch "
            "with GPS and vitals. In hospitals, nurses manage multiple beds from one Virtual Ward queue."
        ),
    },
    {
        "id": "06_benefits",
        "tag": "06 · SOCIAL & PRACTICAL BENEFITS",
        "title": "Built for Real Indian Homes & Rural Clinics",
        "subtitle": "Accessible, multilingual, low-bandwidth, and privacy-respecting",
        "accent": EMERALD,
        "dark": False,
        "bullets": [
            ("Dignity & Independence", "Elderly parents stay safe at home without feeling watched by cameras."),
            ("Relieves Nurse Overload", "Virtual Ward prioritizes critical beds first for small-town hospitals."),
            ("Offline & Multilingual", "Works on Web, offline Android app, 5 Indian languages, and SMS fallback."),
        ],
        "narration": (
            "What are the benefits? Elderly parents keep their independence and dignity. "
            "Families get peace of mind from anywhere. Hospitals reduce nurse overload. "
            "And because it works offline-first on Android, on the web, and with low-bandwidth SMS fallback, "
            "it fits rural and island communities."
        ),
    },
    {
        "id": "07_closing",
        "tag": "07 · TRANSPARENT PROTOTYPE & VISION",
        "title": "Arohasetu — Notice Sooner, Care Better",
        "subtitle": "Live Demo: https://arohasetu.vercel.app · Andaman & Nicobar Islands",
        "accent": BLUE,
        "dark": True,
        "bullets": [
            ("Real Logic Today", "Rules engine, EWS, trends, context fusion, meds, and YOLO fall detection are real."),
            ("Honest Simulation", "Sensor streams and 108/SMS calls are safely simulated until hardware & telecom APIs."),
            ("Ready for Impact", "Affordable home plans + hospital Virtual Ward B2B for VBYLD 2027."),
        ],
        "narration": (
            "In our live demo, sensor streams and telecom calls are simulated for safety, "
            "while our rules engine, Early Warning Score, medication tracker, YOLO fall detection, "
            "and privacy controls run real logic. Arohasetu: Notice sooner, care better."
        ),
    },
]


def load_font(size, bold=False):
    candidates = [
        "C:/Windows/Fonts/segoeuib.ttf" if bold else "C:/Windows/Fonts/segoeui.ttf",
        "C:/Windows/Fonts/arialbd.ttf" if bold else "C:/Windows/Fonts/arial.ttf",
    ]
    for path in candidates:
        if os.path.exists(path):
            return ImageFont.truetype(path, size)
    return ImageFont.load_default()


def get_audio_duration(mp3_path):
    cmd = [
        "ffprobe", "-v", "error", "-show_entries", "format=duration",
        "-of", "default=noprint_wrappers=1:nokey=1", mp3_path
    ]
    out = subprocess.check_output(cmd, text=True).strip()
    return float(out)


def render_slide(scene_idx, scene, out_png):
    dark = scene["dark"]
    bg = NAVY if dark else BG_LIGHT
    img = Image.new("RGB", (WIDTH, HEIGHT), bg)
    draw = ImageDraw.Draw(img)

    accent = scene["accent"]
    title_col = WHITE if dark else SLATE_900
    sub_col = (148, 163, 184) if dark else SLATE_500
    card_bg = SLATE_800 if dark else WHITE
    card_border = SLATE_700 if dark else SLATE_200
    card_title_col = WHITE if dark else SLATE_900
    card_body_col = (203, 213, 225) if dark else SLATE_700

    # Top accent bar
    draw.rectangle([0, 0, WIDTH, 10], fill=accent)

    # Brand header
    f_brand = load_font(28, bold=True)
    f_tag = load_font(24, bold=True)
    f_title = load_font(58, bold=True)
    f_sub = load_font(30, bold=False)
    f_card_t = load_font(32, bold=True)
    f_card_b = load_font(25, bold=False)
    f_foot = load_font(22, bold=False)

    # Top-left Arohasetu pill
    draw.rounded_rectangle([90, 58, 340, 114], radius=14, fill=BLUE)
    draw.text((120, 69), "AROHASETU", font=f_brand, fill=WHITE)

    # Top-right scene tag
    tag_bbox = draw.textbbox((0, 0), scene["tag"], font=f_tag)
    tag_w = tag_bbox[2] - tag_bbox[0]
    draw.rounded_rectangle([WIDTH - 90 - tag_w - 48, 60, WIDTH - 90, 112], radius=24, fill=accent)
    draw.text((WIDTH - 90 - tag_w - 24, 71), scene["tag"], font=f_tag, fill=WHITE)

    # Title & subtitle
    title_lines = textwrap.wrap(scene["title"], width=44)
    y = 165
    for line in title_lines:
        draw.text((90, y), line, font=f_title, fill=title_col)
        y += 72

    draw.text((90, y + 12), scene["subtitle"], font=f_sub, fill=sub_col)

    # 3 feature cards
    card_top = y + 96
    card_w = (WIDTH - 180 - 64) // 3
    card_h = 430
    for i, (b_title, b_body) in enumerate(scene["bullets"]):
        x0 = 90 + i * (card_w + 32)
        x1 = x0 + card_w
        y0 = card_top
        y1 = y0 + card_h
        draw.rounded_rectangle([x0, y0, x1, y1], radius=24, fill=card_bg, outline=card_border, width=3)
        # Card top stripe
        draw.rounded_rectangle([x0 + 28, y0 + 28, x0 + 96, y0 + 82], radius=14, fill=accent)
        draw.text((x0 + 48, y0 + 36), f"0{i+1}", font=f_card_t, fill=WHITE)

        t_lines = textwrap.wrap(b_title, width=22)
        ty = y0 + 115
        for tl in t_lines:
            draw.text((x0 + 28, ty), tl, font=f_card_t, fill=card_title_col)
            ty += 42

        b_lines = textwrap.wrap(b_body, width=30)
        by = ty + 20
        for bl in b_lines:
            draw.text((x0 + 28, by), bl, font=f_card_b, fill=card_body_col)
            by += 36

    # Bottom progress bar & footer
    total = len(SCENES)
    prog_w = int((WIDTH - 180) * ((scene_idx + 1) / total))
    draw.rounded_rectangle([90, HEIGHT - 76, WIDTH - 90, HEIGHT - 64], radius=6, fill=card_border)
    draw.rounded_rectangle([90, HEIGHT - 76, 90 + prog_w, HEIGHT - 64], radius=6, fill=accent)
    draw.text((90, HEIGHT - 48), "Arohasetu · Hack for Social Cause 2027 · Andaman & Nicobar Islands", font=f_foot, fill=sub_col)
    draw.text((WIDTH - 240, HEIGHT - 48), f"Scene {scene_idx+1} of {total}", font=f_foot, fill=sub_col)

    img.save(out_png)


async def generate_audio():
    os.makedirs(TMP_DIR, exist_ok=True)
    durations = []
    audio_paths = []

    for idx, scene in enumerate(SCENES):
        wav_path = os.path.join(TMP_DIR, f"{scene['id']}.wav")
        text_escaped = scene["narration"].replace("'", "''")
        ps_cmd = (
            "Add-Type -AssemblyName System.Speech; "
            "$s = New-Object System.Speech.Synthesis.SpeechSynthesizer; "
            "$s.Rate = 1; "
            f"$s.SetOutputToWaveFile('{wav_path}'); "
            f"$s.Speak('{text_escaped}'); "
            "$s.Dispose()"
        )
        subprocess.run(["powershell", "-NoProfile", "-Command", ps_cmd], check=True)
        dur = get_audio_duration(wav_path)
        durations.append(dur)
        audio_paths.append(wav_path)
        print(f"[TTS Windows-SAPI] {scene['id']}: {dur:.2f}s")
    return durations, audio_paths


def build_video():
    if os.path.exists(TMP_DIR):
        shutil.rmtree(TMP_DIR)
    os.makedirs(TMP_DIR, exist_ok=True)

    durations, audio_paths = asyncio.run(generate_audio())
    total_dur = sum(durations) + len(SCENES) * 0.45
    print(f"Total estimated video duration: {total_dur:.2f}s ({total_dur/60:.2f} min)")

    segment_paths = []
    for idx, (scene, dur, audio_path) in enumerate(zip(SCENES, durations, audio_paths)):
        png_path = os.path.join(TMP_DIR, f"{scene['id']}.png")
        seg_path = os.path.join(TMP_DIR, f"{scene['id']}.mp4")

        render_slide(idx, scene, png_path)
        seg_dur = dur + 0.45  # tiny breathing pause between scenes

        cmd = [
            "ffmpeg", "-y",
            "-loop", "1", "-t", f"{seg_dur:.3f}", "-i", png_path,
            "-i", audio_path,
            "-vf", f"scale={WIDTH}:{HEIGHT},fade=t=in:st=0:d=0.35,fade=t=out:st={max(0.1, seg_dur-0.35):.3f}:d=0.35",
            "-c:v", "libx264", "-tune", "stillimage", "-pix_fmt", "yuv420p", "-r", str(FPS),
            "-c:a", "aac", "-b:a", "192k", "-ar", "44100",
            "-shortest",
            seg_path
        ]
        subprocess.run(cmd, check=True, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
        segment_paths.append(seg_path)
        print(f"[VIDEO] Rendered segment {scene['id']} ({seg_dur:.2f}s)")

    concat_txt = os.path.join(TMP_DIR, "concat.txt")
    with open(concat_txt, "w", encoding="utf-8") as f:
        for sp in segment_paths:
            f.write(f"file '{sp.replace(chr(92), '/')}'\n")

    concat_cmd = [
        "ffmpeg", "-y", "-f", "concat", "-safe", "0", "-i", concat_txt,
        "-c", "copy", "-movflags", "+faststart", OUT_MP4
    ]
    subprocess.run(concat_cmd, check=True, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)

    final_dur = get_audio_duration(OUT_MP4)
    size_mb = os.path.getsize(OUT_MP4) / (1024 * 1024)
    print(f"SUCCESS: {OUT_MP4} | Duration: {final_dur:.2f}s | Size: {size_mb:.2f} MB")

    shutil.rmtree(TMP_DIR, ignore_errors=True)


if __name__ == "__main__":
    build_video()
