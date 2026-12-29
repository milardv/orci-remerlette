"""Génère les sons du jeu avec l'API ElevenLabs (sound effects) dans public/audio/. Ne régénère pas un fichier existant."""
import json, os, subprocess, sys, urllib.request

import numpy as np

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT = os.path.join(ROOT, "public", "audio")
os.makedirs(OUT, exist_ok=True)
KEY = os.environ["ELEVENLABS_API_KEY"]

SOUNDS = {
    "wind": ("Strong steady mountain wind rushing past ears and helmet of a fast skier, continuous, no music", 8, True),
    "chairlift": ("Riding a ski chairlift, steady hum of the steel cable, gentle creaks of the chair, light mountain wind, continuous", 10, True),
    "pylon": ("Chairlift chair passing over pylon rollers, rhythmic metallic clunk clunk clunk", 2.5, False),
    "draglift": ("T-bar drag ski lift ride, skis sliding on the lift track, cable whirring and spring creaking, continuous", 8, True),
    "fall-hit-1": ("Heavy human body slamming at high speed into hard packed snow, one massive deep bassy thud with a dry crunch and burst of snow, cinematic, close-up, immediate attack, no voice", 1.4, False),
    "fall-hit-2": ("Body crashing hard on compact snow, single powerful low impact with ski jacket and backpack slap, crushed snow debris falling, close-up, immediate attack, no voice", 1.3, False),
    "fall-hit-3": ("Heavy tumbling body bouncing on snow, one dull muffled thump with crunchy snow and clothing rustle, close-up, immediate attack, no voice", 0.9, False),
    "fall-ski": ("Alpine ski bindings violently released in a crash, loud sharp mechanical double snap, then two skis clattering and tumbling over hard snow, close-up, immediate attack, no voice", 2.2, False),
    "fall-slide": ("Human body in ski clothes tumbling and sliding fast down a snowy slope, continuous rough snow rushing and nylon fabric scraping, steady, close-up, no voice, no music", 6, True),
    "fall-deep": ("Cinematic slow motion hit, very deep sub bass drop with a dark airy reverse tail fading out, no melody, no voice", 2.2, False),
    "fall-oof": ("Short breathless effort grunt of a person having the wind knocked out, single muffled exhale oof, close-up, dry", 0.7, False),
    "resort": ("Busy ski resort base area ambience in the french alps, distant crowd chatter, children laughing, ski boots, faint distant music, loop", 12, True),
    "alpine": ("Quiet high alpine mountain ambience in winter, soft breeze, occasional distant alpine choughs calling, peaceful, loop", 12, True),
    "radio": ("Handheld walkie-talkie squelch, one short crackling radio static burst then a click as the push-to-talk opens, close-up, dry, no voice", 0.7, False),
    "zip-line": ("Riding a very fast zip line, steel trolley pulleys whirring at high speed on a steel cable, steady metallic singing hum, continuous, no voice, no music", 6, True),
    "zip-stop": ("Zip line trolley hitting the spring brake at arrival, metallic clunk then long coil springs compressing and rattling, close-up, no voice", 2.0, False),
    "dogs-run": ("Team of eight huskies galloping on snow pulling a wooden sled, fast paws on snow, panting breath, light harness jingle, continuous, close-up, no barking, no voice, no music", 6, True),
    "bark-1": ("Two excited husky sled dogs barking and yelping eager to run, outdoors on snow, close-up, no human voice", 1.8, False),
    "bark-2": ("One siberian husky howling happily, short howl, outdoors, close-up, no human voice", 2.0, False),
    "giggle-1": ("Group of friends laughing and screaming with joy while sledding down a snowy hill, outdoors, no words, no music", 2.2, False),
    "giggle-2": ("Group of friends shouting a long joyful wooo on a bumpy sledge ride, outdoors, no words, no music", 2.0, False),
    "firework-1": ("One single firework rocket exploding high in the night sky, deep boom with mountain echo then light crackle, distant, no crowd", 2.6, False),
    "firework-2": ("One single large firework burst, low boom and long glittering crackle, echo in a valley, no crowd", 3.0, False),
    "diesel": ("Heavy snow groomer cab, large diesel engine running at steady medium speed, low rumble with hydraulic hum, continuous, no voice, no music, no beeping", 8, True),
    "stake": ("Bamboo pole being hammered into hard packed snow, three firm dull thuds, close-up, outdoors, no voice", 1.6, False),
    "click": ("Clean soft modern video game menu click, short", 0.5, False),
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
    "joy-1": ("One single tipsy happy adult shouting a long joyful playful whoop woohoo outdoors in the mountains, slightly wobbly, cheerful, close-up, no words, no music, no crowd", 1.6, False),
    "joy-2": ("One single tipsy adult bursting into a short goofy happy chuckle giggle, warm and silly, close-up, outdoors, no words, no music, no crowd", 1.5, False),
    "joy-3": ("One single tipsy adult happily humming a short silly wobbly off-key la la la tune, cheerful, close-up, outdoors, no music, no instruments, no crowd", 2.6, False),
    "cheer": ("Small group of friends cheering and whooping after a ski trick, short outdoor applause, mountain, no words", 2.5, False),
    "ski-glide": ("Close-up of alpine skis gliding flat on cold groomed snow at medium speed, soft airy continuous hiss with fine grain, very steady, dry recording, no wind, no voice, no music", 7, True),
    "ski-carve": ("Close-up of sharp ski edges carving a hard turn on firm groomed snow, dense crisp tearing hiss with low rumble, constant intensity, very steady, no wind, no voice, no music", 7, True),
    "ski-scrape": ("Continuous uninterrupted rough scraping noise of metal ski edges dragged sideways over icy packed snow, dense coarse grainy texture like a snow shovel dragged forever, no pauses, constant loudness, no voice, no music", 6, True),
    "ski-powder": ("Close-up of skis floating through deep light powder snow, muffled soft swooshing snow flowing over the skis, very steady, no wind, no voice, no music", 7, True),
    "ski-chatter": ("Close-up of skis vibrating and slapping rapidly on hard bumpy snow at very high speed, fast regular dry rattling flutter, very steady, no voice, no music", 5, True),
    "bite-1": ("Ski edges suddenly biting into firm snow at the start of a turn, one short crisp crunchy slice, close-up, immediate attack, dry, no voice", 0.7, False),
    "bite-2": ("One short sharp swish crunch of a ski edge digging into packed snow, close-up, immediate attack, dry, no voice", 0.7, False),
    "bite-3": ("Quick ski edge set on hard snow, single short scraping crunch, close-up, immediate attack, dry, no voice", 0.7, False),
    "pole-1": ("One single ski pole tip stabbing packed snow, short dry crunchy tick, close-up, immediate attack, no voice", 0.5, False),
    "pole-2": ("One single metal ski pole tip planted in firm snow, short crisp squeaky crunch, close-up, immediate attack, no voice", 0.5, False),
    "pole-3": ("One single light tap of a ski pole basket hitting packed snow, short soft crunch, close-up, immediate attack, no voice", 0.5, False),
    "ski-stop": ("End of a hockey stop on skis, last short scrape then loose snow spray falling and settling on the ground, close-up, immediate attack, no voice", 1.4, False),
    "land-soft": ("Skis landing gently on soft snow after a small jump, one cushioned thump with a light snow puff, close-up, immediate attack, no voice", 0.9, False),
    "land-hard": ("Skier landing a big jump on hard packed snow, one heavy double ski slap and deep thud with snow spray, close-up, immediate attack, no voice", 1.1, False),
    "ski-pop": ("Skis springing off the snow at the lip of a jump, one short snappy flick with a snow brush, close-up, immediate attack, no voice", 0.6, False),
    "ski-step-1": ("One single sliding step on alpine skis on packed snow, short soft brushing shuffle, close-up, immediate attack, no voice", 0.6, False),
    "ski-step-2": ("One ski pushed forward on crunchy snow, single short sliding crunch, close-up, immediate attack, no voice", 0.6, False),
    "swing": ("One fast body rotation through the air, single short airy whoosh with ski jacket flutter, immediate attack, no voice", 0.8, False),
    "gate": ("Ski lift turnstile beep and mechanical gate opening at the chairlift boarding area", 1.5, False),
}


# bruits de contact : le choc doit tomber au tout début du fichier, sans élan avant
HIT = {"fall-hit-1", "fall-hit-2", "fall-hit-3", "fall-ski", "fall-deep", "fall-oof", "bite-1", "bite-2", "bite-3", "pole-1", "pole-2", "pole-3", "ski-stop", "land-soft", "land-hard", "ski-pop", "ski-step-1", "ski-step-2", "swing"}
RATE = 44100


def envelope(x, seconds):
    n = max(1, int(RATE * seconds))
    total = np.concatenate([[0], np.cumsum((x.astype(np.float64) ** 2).mean(1))])
    at = np.arange(len(x)); lo, hi = np.maximum(0, at - n // 2), np.minimum(len(x), at + n // 2 + 1)
    return np.sqrt((total[hi] - total[lo]) / (hi - lo))


def polish(path, name, loop):
    raw = subprocess.run(["ffmpeg", "-loglevel", "error", "-i", path, "-ac", "2", "-ar", str(RATE), "-f", "f32le", "-"], capture_output=True, check=True).stdout
    x = np.frombuffer(raw, np.float32).reshape(-1, 2).copy()
    if loop:
        # intensité constante : c'est le jeu qui la fait varier avec le geste
        level = envelope(np.concatenate([x, x, x]), 0.25)[len(x):2 * len(x)]
        x *= (0.09 / np.maximum(level, np.median(level) * 0.2))[:, None]
        x = np.tanh(x)
    else:
        level = envelope(x, 0.005)
        start = np.argmax(level > level.max() * (0.6 if name in HIT else 0.06)) - int(RATE * 0.006)
        x = x[max(0, start):]
        end = len(x) - np.argmax(envelope(x, 0.02)[::-1] > level.max() * 0.004)
        x = x[:end] * (0.8 / np.abs(x).max())
        fade = min(len(x), int(RATE * 0.003)), min(len(x), int(RATE * 0.03))
        x[:fade[0]] *= np.linspace(0, 1, fade[0])[:, None]
        x[-fade[1]:] *= np.linspace(1, 0, fade[1])[:, None]
    subprocess.run(["ffmpeg", "-loglevel", "error", "-y", "-f", "f32le", "-ar", str(RATE), "-ac", "2", "-i", "-", "-b:a", "128k", path], input=x.astype(np.float32).tobytes(), check=True)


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
        polish(path, name, loop)
        print("ok", name)
    except urllib.error.HTTPError as e:
        print("ERR", name, e.code, e.read()[:300], file=sys.stderr)


if __name__ == "__main__":
    for n, (t, d, l) in SOUNDS.items():
        if len(sys.argv) > 1 and n not in sys.argv[1:]:
            continue
        gen(n, t, d, l)
