"""Convert the source sound effects (a folder of .wav files) into the game's one sound file, public/sfx/sprite.mp3
(every sound one after another, with gaps), and where each one starts and how long it lasts, src/ui/sfx-sprite.json.
One file, not ninety: the web build has a cap on its number of files. Each sound is trimmed of leading silence, cut
to a maximum length (with a short fade), made mono, levelled to a common loudness, and encoded at 64 kbit/s.
    python3 tools/build_sfx.py <folder of .wav files>"""
import json, os, subprocess, sys, tempfile, wave

# game name: (source file, max seconds or None)
SOUNDS = {
    # interface
    'click': ('click', None), 'buy': ('itempickup', None), 'sell': ('goldpickup', None), 'deploy': ('Walk', None),
    'refresh': ('pageturn', 0.8), 'upgrade': ('unlocked', 2.0), 'power': ('activate', 1.4), 'hero_fx': ('spell1', None),
    'deal': ('doot', None), 'battle': ('fight', None), 'to_shop': ('warpin', None), 'summon': ('cast-summon', 1.0),
    'panel_open': ('panelopen', None), 'panel_close': ('panelclose', None), 'menu_go': ('select-go', 1.0),
    'reveal': ('gwt-unitselect', 1.0), 'achievement': ('chimeloud', None), 'win': ('capture flag', None), 'lose': ('uhoh', None),
    'triple': ('rescue', 2.3), 'ban': ('metalwhack', None), 'anomaly': ('lightning', 2.5),
    # battle
    'hit': ('punch', None), 'destroy': ('heavy_land', None), 'zap': ('magicarrow', None), 'shield_break': ('glassbreak', None),
    'taunt': ('armor', None), 'reborn': ('Rush', None), 'gem': ('gem', None), 'gem_land': ('gem-catch', None),
    'frog_jump': ('Skill_Jump', None), 'bump': ('bump', None), 'stat_up': ('quest', 1.2),
    # unit attacks, shots and abilities
    'tank': ('tank', None), 'slash': ('ninjaslash', None), 'slash2': ('ninjaslash2', None), 'bulldoze': ('bulldoze', 1.3),
    'mech_hit': ('mech-hit', 1.2), 'robot': ('robot01', None), 'rev': ('rev', 1.2), 'engine': ('enginerev', 1.2),
    'bite': ('bite', None), 'metal_whack': ('metalwhack', None), 'smash': ('smash', 1.2), 'whack': ('whack', 1.0),
    'laser': ('laser', 1.0), 'arrow': ('arrow', None), 'catapult': ('catapult', 1.4), 'throw': ('Monster_Throw_Stone', None),
    'fire': ('Set Flame', None), 'chain': ('chainpull', None), 'explosion': ('explosion6', 1.5), 'bomb': ('Bomb', None),
    'hack': ('hack', None), 'hack2': ('hack2', 1.2), 'tech': ('techsound', 1.2), 'soda': ('soda', 1.4), 'oil': ('oil-pickup', None),
    'heal': ('Fairy Heal', None), 'chest': ('chestopen', None), 'door': ('door', 1.2), 'scary': ('scary2', None),
    'scary_face': ('scaryshit', 1.5), 'skeleton': ('skellriff2', None), 'dark': ('darkbinding', None),
    'phoenix': ('teleportfire', None), 'energy_shield': ('energysheild', 1.2), 'hammer': ('hammering', 1.2),
    'till': ('91924__benboncan__till-with-bell', None), 'winchip': ('MC_winchip_srk_03_unapproved', None),
    'eat': ('eatfrieddough', 1.2), 'water': ('effect_splash', 1.4), 'water_force': ('waterforce', None), 'rain': ('rain', 1.5),
    'servo': ('servo', None), 'teleport': ('teleport', 1.2), 'weird': ('weirdnoise', None), 'weird2': ('weirdnoise2', None),
    'weird3': ('weirdnoise3', None), 'caravan': ('caravan1', 1.5), 'drill': ('drill', 1.2), 'bounce': ('bounce', None),
    'fork': ('fork', None), 'coin': ('coin', None), 'fail': ('cantcast', None), 'fanfare': ('fanfare_full', None),
    'laugh': ('Laugh', None), 'barrier': ('barrier1', 1.2), 'gale': ('Gale', 1.4), 'earthquake': ('sewer_earthquake', 1.6),
    'slime': ('SlimeFlatten', None), 'squid': ('squidattack', None), 'squid_pop': ('demonsquidpop', 1.2), 'roast': ('Rotisserie', 1.2),
    'lich_sap': ('LichSap', 1.4), 'chill': ('chill', 1.4), 'ice_wall': ('Ice_Wall', 1.4), 'ice': ('Ice', None), 'scream': ('Auro Scream', 1.4),
    'learn_spell': ('Learn_Spell', None), 'orb': ('OrbCollect', None), 'back': ('backButtonPress', None), 'brute': ('brutebump', None),
    'troggle': ('troggleattack', None), 'bomb_lay': ('Bomb_Lay', None), 'blazing': ('Blazing_On', None), 'bat': ('bat_summon', 1.2),
    'crush': ('crush', 1.2), 'rush': ('Rush', None), 'guardian': ('Guardian', None), 'kiss': ('Kiss', None), 'rocket': ('Rocket', None),
    'rune': ('Rune', None), 'curse': ('cursecandy', None), 'abomination': ('Abomination', None), 'current': ('current', None), 'ninja_jump': ('SlimeLaunch', None), 'howl': ('agnethdeath', 1.6), 'note_a': ('A', 1.0), 'note_b': ('B', 1.0), 'note_c': ('C', 1.0), 'note_d': ('D', 1.0),
    'note_e': ('E', 1.0), 'note_f': ('F', 1.0), 'note_g': ('G', 1.0), 'octave': ('Octave', 1.2),
}

RATE = 44100
GAP = 0.25  # seconds of silence between sounds (the decoder may shift things by a few ms)

def main(src, out='public/sfx/sprite.mp3', index='src/ui/sfx-sprite.json'):
    tmp = tempfile.mkdtemp()
    pcm = bytearray(b'\0\0' * int(RATE * GAP))
    where = {}
    for name, (f, mx) in SOUNDS.items():
        filt = ['silenceremove=start_periods=1:start_threshold=-50dB', 'aformat=channel_layouts=mono']
        if mx: filt += [f'atrim=0:{mx}', f'afade=t=out:st={max(0, mx - 0.15)}:d=0.15']
        filt += ['loudnorm=I=-16:TP=-1.5:LRA=11', f'aresample={RATE}']
        w = os.path.join(tmp, name + '.wav')
        subprocess.run(['ffmpeg', '-hide_banner', '-loglevel', 'error', '-y', '-i', os.path.join(src, f + '.wav'),
                        '-af', ','.join(filt), '-ac', '1', '-ar', str(RATE), '-c:a', 'pcm_s16le', w], check=True)
        with wave.open(w) as r:
            data = r.readframes(r.getnframes())
        start = len(pcm) / 2 / RATE
        pcm += data
        where[name] = [round(start, 4), round(len(data) / 2 / RATE, 4)]
        pcm += b'\0\0' * int(RATE * GAP)
    allw = os.path.join(tmp, 'all.wav')
    with wave.open(allw, 'wb') as o:
        o.setnchannels(1); o.setsampwidth(2); o.setframerate(RATE); o.writeframes(bytes(pcm))
    os.makedirs(os.path.dirname(out), exist_ok=True)
    subprocess.run(['ffmpeg', '-hide_banner', '-loglevel', 'error', '-y', '-i', allw, '-c:a', 'libmp3lame', '-b:a', '64k', out], check=True)
    with open(index, 'w') as f:
        json.dump(where, f, indent=0)
    print(len(SOUNDS), 'sounds,', round(len(pcm) / 2 / RATE, 1), 's,', os.path.getsize(out) // 1024, 'KB')

if __name__ == '__main__':
    main(sys.argv[1])
