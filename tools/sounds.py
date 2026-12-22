"""Génère les sons du jeu avec l'API ElevenLabs (sound effects) dans public/audio/. Ne régénère pas un fichier existant."""
import json, os, re, subprocess, sys, urllib.request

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
    "ski-drop": ("Pair of alpine skis dropped flat onto packed snow, two wooden plastic slaps with a light metallic rattle of the bindings, close-up, no voice", 1.3, False),
    "ski-in": ("Ski boot stepping down into an alpine ski binding, one single loud crisp mechanical double click clack snap, close-up, outdoors on snow, no voice", 0.9, False),
    "ski-out": ("Alpine ski binding released by pushing the heel lever down with a ski pole, spring tension creak then one sharp metallic pop clack, close-up, no voice", 1.0, False),
    "ski-lift": ("Picking up a pair of skis from the snow, snow brushing, the two skis clapping together, ski brakes rattling, jacket rustle, close-up, no voice", 1.6, False),
    "ski-plant": ("Pair of skis stuck upright tail first into deep snow, firm crunchy stab, slight rattle, close-up", 0.9, False),
    "boot-snow": ("One single footstep of a heavy rigid ski boot on packed crunchy snow, close-up, dry", 0.6, False),
    "ski-grab": ("Gloved hand slapping and grabbing a ski in mid air, short plastic slap, close-up, dry", 0.5, False),
    "tow-grab": ("Ski platter lift pole grabbed by a gloved hand, metal pole rattle, then the spring box stretching with a ratcheting whirr, close-up, no voice", 1.6, False),
    "tow-release": ("Ski platter lift pole released, spring recoil snapping the metal pole back up, light swinging rattle, close-up, no voice", 1.4, False),
    "bar-down": ("Chairlift safety bar pulled down, metal hinge squeak then one solid padded metal clunk, close-up, outdoors, no voice", 1.5, False),
    "bar-up": ("Chairlift safety bar pushed up overhead, metal hinge creak then a dull metal clank at the stop, close-up, outdoors, no voice", 1.4, False),
    "cheer": ("Small group of friends cheering and whooping after a ski trick, short outdoor applause, mountain, no words", 2.5, False),
    "gate": ("Ski lift turnstile beep and mechanical gate opening at the chairlift boarding area", 1.5, False),
}


# sons courts : l'attaque doit tomber pile sur l'image, à un niveau comparable
TIGHT = {"ski-drop", "ski-in", "ski-out", "ski-lift", "ski-plant", "boot-snow", "ski-grab", "tow-grab", "tow-release", "bar-down", "bar-up"}


def tighten(path):
    cut = "silenceremove=start_periods=1:start_threshold=-34dB"
    log = subprocess.run(["ffmpeg", "-hide_banner", "-i", path, "-af", cut + ",volumedetect", "-f", "null", "-"], capture_output=True, text=True).stderr
    gain = -2 - float(re.search(r"max_volume: (-?[\d.]+)", log).group(1))
    subprocess.run(["ffmpeg", "-loglevel", "error", "-y", "-i", path, "-af", f"{cut},volume={gain:.1f}dB", "-b:a", "128k", path + ".tmp.mp3"], check=True)
    os.replace(path + ".tmp.mp3", path)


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
        if name in TIGHT:
            tighten(path)
        print("ok", name)
    except urllib.error.HTTPError as e:
        print("ERR", name, e.code, e.read()[:300], file=sys.stderr)


if __name__ == "__main__":
    for n, (t, d, l) in SOUNDS.items():
        if len(sys.argv) > 1 and n not in sys.argv[1:]:
            continue
        gen(n, t, d, l)
