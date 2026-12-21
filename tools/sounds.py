"""Génère les sons du jeu avec l'API ElevenLabs (sound effects) dans public/audio/. Ne régénère pas un fichier existant."""
import json, os, sys, urllib.request

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT = os.path.join(ROOT, "public", "audio")
os.makedirs(OUT, exist_ok=True)
KEY = os.environ["ELEVENLABS_API_KEY"]

SOUNDS = {
    "wind": ("Strong steady mountain wind rushing past ears and helmet of a fast skier, continuous, no music", 8, True),
    "carve": ("Continuous close-up sound of ski edges carving on firm groomed corduroy snow, crisp hissing, steady, no voice", 6, True),
    "powder": ("Skis gliding through deep soft powder snow, soft continuous whooshing and swishing, steady loop", 6, True),
    "skid": ("Skier hockey stop, skis skidding sideways scraping hard packed snow, spray of snow", 2.5, False),
    "glide": ("Skis gliding straight on smooth packed snow, soft quiet continuous hiss", 6, True),
    "chairlift": ("Riding a ski chairlift, steady hum of the steel cable, gentle creaks of the chair, light mountain wind, continuous", 10, True),
    "pylon": ("Chairlift chair passing over pylon rollers, rhythmic metallic clunk clunk clunk", 2.5, False),
    "draglift": ("T-bar drag ski lift ride, skis sliding on the lift track, cable whirring and spring creaking, continuous", 8, True),
    "crash": ("Skier falling hard and tumbling into snow, body thud, skis clattering, snow spray", 2.5, False),
    "land": ("Skier landing a jump on packed snow, solid thump with ski slap", 1, False),
    "resort": ("Busy ski resort base area ambience in the french alps, distant crowd chatter, children laughing, ski boots, faint distant music, loop", 12, True),
    "alpine": ("Quiet high alpine mountain ambience in winter, soft breeze, occasional distant alpine choughs calling, peaceful, loop", 12, True),
    "pole": ("Ski pole planting in snow, short crunch", 0.6, False),
    "click": ("Clean soft modern video game menu click, short", 0.5, False),
    "whoosh": ("Fast air whoosh of a skier flying through the air during a jump", 1.2, False),
    "gate": ("Ski lift turnstile beep and mechanical gate opening at the chairlift boarding area", 1.5, False),
}


def gen(name, text, dur, loop):
    path = os.path.join(OUT, name + ".mp3")
    if os.path.exists(path):
        return
    body = {"text": text, "duration_seconds": max(0.5, dur), "prompt_influence": 0.45, "model_id": "eleven_text_to_sound_v2"}
    if loop:
        body["loop"] = True
    req = urllib.request.Request("https://api.elevenlabs.io/v1/sound-generation?output_format=mp3_44100_128", data=json.dumps(body).encode(),
                                 headers={"xi-api-key": KEY, "Content-Type": "application/json"})
    try:
        with urllib.request.urlopen(req, timeout=180) as r:
            open(path, "wb").write(r.read())
        print("ok", name)
    except urllib.error.HTTPError as e:
        print("ERR", name, e.code, e.read()[:300], file=sys.stderr)


if __name__ == "__main__":
    for n, (t, d, l) in SOUNDS.items():
        if len(sys.argv) > 1 and n not in sys.argv[1:]:
            continue
        gen(n, t, d, l)
