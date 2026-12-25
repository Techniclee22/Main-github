#!/usr/bin/env python3
"""
Generate a professional, masterclass-level presentation on film techniques
used in the Reaping Scene of 'The Hunger Games' (2012, dir. Gary Ross).
"""

import os
from pptx import Presentation
from pptx.util import Inches, Pt
from pptx.enum.text import PP_ALIGN
from pptx.dml.color import RGBColor
from pptx.enum.shapes import MSO_SHAPE

# 16:9 Widescreen dimensions
SLIDE_WIDTH = Inches(13.333)
SLIDE_HEIGHT = Inches(7.5)

# Color Palette inspired by Panem & District 12:
# Deep charcoal / industrial slate / muted copper gold / cold steel / pure white
BG_DARK = RGBColor(17, 24, 39)          # #111827 deep slate
CARD_BG = RGBColor(31, 41, 55)          # #1F2937 charcoal card
CARD_BORDER = RGBColor(55, 65, 81)      # #374151 subtle slate border
ACCENT_GOLD = RGBColor(217, 119, 6)     # #D97706 warm copper amber
ACCENT_CYAN = RGBColor(56, 189, 248)    # #38BDF8 cold steel blue
TEXT_WHITE = RGBColor(249, 250, 251)    # #F9FAFB crisp white
TEXT_MUTED = RGBColor(156, 163, 175)    # #9CA3AF light gray
TAG_BG = RGBColor(45, 55, 72)           # #2D3748 pill bg
ACCENT_RED = RGBColor(239, 68, 68)      # #EF4444 red accent for danger/blood

def create_deck():
    prs = Presentation()
    prs.slide_width = SLIDE_WIDTH
    prs.slide_height = SLIDE_HEIGHT
    blank_layout = prs.slide_layouts[6]  # Blank slide

    def add_bg(slide):
        bg = slide.shapes.add_shape(MSO_SHAPE.RECTANGLE, 0, 0, SLIDE_WIDTH, SLIDE_HEIGHT)
        bg.fill.solid()
        bg.fill.fore_color.rgb = BG_DARK
        bg.line.fill.background()
        return bg

    def add_header(slide, category_tag, title_text, subtitle_text=None):
        # Category pill / tracker
        if category_tag:
            tag_box = slide.shapes.add_textbox(Inches(0.8), Inches(0.5), Inches(11.7), Inches(0.4))
            tf_tag = tag_box.text_frame
            tf_tag.word_wrap = True
            tf_tag.margin_left = tf_tag.margin_top = tf_tag.margin_right = tf_tag.margin_bottom = 0
            p_tag = tf_tag.paragraphs[0]
            p_tag.text = category_tag.upper()
            p_tag.font.size = Pt(11)
            p_tag.font.bold = True
            p_tag.font.color.rgb = ACCENT_GOLD
            p_tag.font.name = "Arial"

        # Slide Main Title
        title_box = slide.shapes.add_textbox(Inches(0.8), Inches(0.85), Inches(11.7), Inches(0.8))
        tf_title = title_box.text_frame
        tf_title.word_wrap = True
        tf_title.margin_left = tf_title.margin_top = tf_title.margin_right = tf_title.margin_bottom = 0
        p_title = tf_title.paragraphs[0]
        p_title.text = title_text
        p_title.font.size = Pt(26)
        p_title.font.bold = True
        p_title.font.color.rgb = TEXT_WHITE
        p_title.font.name = "Arial"

        if subtitle_text:
            p_sub = tf_title.add_paragraph()
            p_sub.text = subtitle_text
            p_sub.font.size = Pt(13)
            p_sub.font.color.rgb = TEXT_MUTED
            p_sub.font.name = "Arial"

    def add_card(slide, left, top, width, height, title, items, badge=None, border_color=CARD_BORDER):
        # Card background container
        card = slide.shapes.add_shape(MSO_SHAPE.ROUNDED_RECTANGLE, left, top, width, height)
        card.fill.solid()
        card.fill.fore_color.rgb = CARD_BG
        card.line.color.rgb = border_color
        card.line.width = Pt(1.5)

        tb = slide.shapes.add_textbox(left + Inches(0.25), top + Inches(0.25), width - Inches(0.5), height - Inches(0.5))
        tf = tb.text_frame
        tf.word_wrap = True
        tf.margin_left = tf.margin_top = tf.margin_right = tf.margin_bottom = 0

        # Title & Badge
        p_title = tf.paragraphs[0]
        p_title.text = title
        p_title.font.size = Pt(16)
        p_title.font.bold = True
        p_title.font.color.rgb = ACCENT_GOLD if not badge else TEXT_WHITE
        p_title.font.name = "Arial"

        if badge:
            p_badge = tf.add_paragraph()
            p_badge.text = f"[{badge}]"
            p_badge.font.size = Pt(10)
            p_badge.font.bold = True
            p_badge.font.color.rgb = ACCENT_CYAN
            p_badge.font.name = "Arial"

        # Content lines
        for item in items:
            p = tf.add_paragraph()
            p.font.name = "Arial"
            p.font.size = Pt(12)
            p.space_before = Pt(8)
            if isinstance(item, tuple):
                bold_prefix, normal_text = item
                run1 = p.add_run()
                run1.text = "• " + bold_prefix + ": "
                run1.font.bold = True
                run1.font.color.rgb = TEXT_WHITE
                run2 = p.add_run()
                run2.text = normal_text
                run2.font.bold = False
                run2.font.color.rgb = TEXT_MUTED
            else:
                p.text = "• " + item
                p.font.color.rgb = TEXT_MUTED

    def add_speaker_notes(slide, notes_text):
        notes_slide = slide.notes_slide
        tf = notes_slide.notes_text_frame
        tf.text = notes_text

    # ==========================================
    # SLIDE 1: Title Slide
    # ==========================================
    s1 = prs.slides.add_slide(blank_layout)
    add_bg(s1)

    # Accent decorative top bar
    top_bar = s1.shapes.add_shape(MSO_SHAPE.RECTANGLE, Inches(0.8), Inches(1.2), Inches(1.5), Inches(0.08))
    top_bar.fill.solid()
    top_bar.fill.fore_color.rgb = ACCENT_GOLD
    top_bar.line.fill.background()

    # Title box
    tbox = s1.shapes.add_textbox(Inches(0.8), Inches(1.5), Inches(11.7), Inches(3.0))
    tf1 = tbox.text_frame
    tf1.word_wrap = True
    
    p = tf1.paragraphs[0]
    p.text = "FILM TECHNIQUES ANALYSIS"
    p.font.size = Pt(16)
    p.font.bold = True
    p.font.color.rgb = ACCENT_GOLD
    p.font.name = "Arial"

    p2 = tf1.add_paragraph()
    p2.text = "The Reaping Scene in The Hunger Games (2012)"
    p2.font.size = Pt(36)
    p2.font.bold = True
    p2.font.color.rgb = TEXT_WHITE
    p2.font.name = "Arial"
    p2.space_before = Pt(10)

    p3 = tf1.add_paragraph()
    p3.text = "Director: Gary Ross | Cinematographer: Tom Stern, ASC, AFC | Scene Run-time: ~10 Minutes"
    p3.font.size = Pt(16)
    p3.font.color.rgb = TEXT_MUTED
    p3.font.name = "Arial"
    p3.space_before = Pt(12)

    # Overview 3 highlight cards at bottom
    c_w = Inches(3.64)
    c_gap = Inches(0.38)
    c_h = Inches(2.0)
    top_pos = Inches(4.7)

    add_card(s1, Inches(0.8), top_pos, c_w, c_h, "Atmosphere of Dread", [
        ("Cinematic Goal", "Establish total totalitarian subjugation & somatic dread"),
        ("Audience Impact", "Visceral immersion in poverty, fear, and powerless civilian terror")
    ])

    add_card(s1, Inches(0.8) + c_w + c_gap, top_pos, c_w, c_h, "Stylistic Convergence", [
        ("Visuals", "Handheld cinema verite camera + high contrast desaturated palettes"),
        ("Soundscape", "Dramatic silence, industrial noise, and subjective audio dropouts")
    ])

    add_card(s1, Inches(0.8) + (c_w + c_gap)*2, top_pos, c_w, c_h, "Climactic Sacrificial Beat", [
        ("The Turning Point", "Prim's name drawn; Katniss's instinctual volunteer call"),
        ("Emotional Climax", "Defiant 3-finger salute and militaristic Peacekeeper suppression")
    ])

    add_speaker_notes(s1, 
        "Welcome everyone. Today we are conducting a deep-dive film analysis into one of the most iconic "
        "and technically masterful sequences in modern cinema: The Reaping scene from Gary Ross's 2012 adaptation of 'The Hunger Games'. "
        "Cinematographer Tom Stern (known for his long collaboration with Clint Eastwood) brings a gritty documentary aesthetic "
        "that sets the entire moral and political stakes of Panem. In this presentation, we will break down cinematography, sound design, "
        "mise-en-scene, editing, costume, and symbolic blocking."
    )

    # ==========================================
    # SLIDE 2: Dramatic Context & Narrative Stakes
    # ==========================================
    s2 = prs.slides.add_slide(blank_layout)
    add_bg(s2)
    add_header(s2, "Context & Worldbuilding", "Dramatic Stakes & The Ritual of Subjugation", "How Gary Ross frames the Capitol's annual psychological terrorism ritual")

    c_w2 = Inches(5.66)
    c_h2 = Inches(5.0)

    add_card(s2, Inches(0.8), Inches(1.8), c_w2, c_h2, "Narrative Function of The Reaping", [
        ("Institutionalized Terror", "An annual lottery forcing 12-18 year olds into gladiatorial combat as punishment for past rebellion."),
        ("Psychological Subjugation", "District 12 residents are systematically herded, finger-pricked for DNA, and forced to celebrate their children's slaughter."),
        ("The Tesserae Economy", "Poverty is weaponized: starving families buy extra grain/oil by entering their children's names multiple times, increasing death odds."),
        ("Katniss's Internal Drive", "Protecting her 12-year-old sister Primrose, whose name is entered only once, making the final draw a cruel statistical nightmare.")
    ], badge="Story Context")

    add_card(s2, Inches(6.86), Inches(1.8), c_w2, c_h2, "Thematic Core: Oppression vs. Humanity", [
        ("The Panopticon State", "Armed Peacekeepers, barbed wire fences, watchtowers, and surveillance remind citizens of zero escape."),
        ("Commodified Tragedy", "Effie Trinket turns lethal sacrifice into glossy television entertainment: 'Happy Hunger Games, and may the odds be ever in your favor!'"),
        ("The Somatic Reality", "The camera refuses Hollywood glamour; it focuses on trembling hands, dry throats, crying toddlers, and muddy dirt roads."),
        ("The Silent Revolt", "Silence and gesture become the only permitted resistance against total autocratic dominance.")
    ], badge="Thematic Engine")

    add_speaker_notes(s2,
        "Before analyzing the craft, we must understand the narrative function. The Reaping is not merely an exposition dump; "
        "it is a demonstration of systemic trauma. The Capitol weaponizes poverty through the tesserae system. "
        "Notice how the scene builds from quiet domestic morning routines to massive public spectacle. "
        "The scene's dramatic core is the collision between intimate sisterly love and monstrous bureaucratic violence."
    )

    # ==========================================
    # SLIDE 3: Cinematography I - Handheld & Cinema Verite
    # ==========================================
    s3 = prs.slides.add_slide(blank_layout)
    add_bg(s3)
    add_header(s3, "Cinematography", "Camera Movement: Handheld Cinema Verite", "Creating an unfiltered, documentary sense of immediate, palpable panic")

    c3_w = Inches(3.64)
    c3_h = Inches(5.0)

    add_card(s3, Inches(0.8), Inches(1.8), c3_w, c3_h, "Documentary Handheld", [
        ("Shaky-Cam Technique", "Operated with active organic sway rather than smooth Steadicam or dolly tracks."),
        ("Unsettled Eyeline", "The lens constantly micro-adjusts, mimicking a terrified observer standing within the crowd."),
        ("Somatic Empathy", "Viewers physically register Katniss's adrenaline, hyperventilation, and dread through visual instability."),
        ("Realism vs Fantasy", "Strikes down YA glossy tropes, anchoring Panem in historic labor-camp realism.")
    ], badge="Motion Dynamic")

    add_card(s3, Inches(0.8) + c3_w + c_gap, Inches(1.8), c3_w, c3_h, "Dutch Angles & Disorientation", [
        ("Off-Axis Tilting", "Tilted framing as citizens line up, reflecting psychological imbalance and societal fracture."),
        ("Crowd Claustrophobia", "Bodies cut across the foreground, obscuring sightlines and emphasizing entrapped confusion."),
        ("The Check-In Line", "Low, jarring angles capture the cold mechanical finger-prick blood registration station."),
        ("Disrupted Spatial Logic", "Prevents the viewer from feeling safe or grounded in a stable architectural perspective.")
    ], badge="Framing Geometry")

    add_card(s3, Inches(0.8) + (c3_w + c_gap)*2, Inches(1.8), c3_w, c3_h, "High vs Low Angle Power Dynamics", [
        ("Low Angles on Peacekeepers", "Armed guards in rigid white armor tower over emaciated miners and children."),
        ("High Angles on District Youth", "Plunging wide shots frame the children separated by age in barricaded pens like livestock."),
        ("Effie on the Stage Podium", "Elevated platform creates a visual hierarchy of Capitol aristocracy looking down upon subjects."),
        ("Visual Tyranny", "Framing repeatedly reinforces who possesses weapons and who is destined for slaughter.")
    ], badge="Hierarchical Angles")

    add_speaker_notes(s3,
        "Director Gary Ross and DP Tom Stern deliberately avoided classic Hollywood polish. "
        "By employing handheld cinema verite, they evoke the visual language of war correspondence and social realism. "
        "The camera breathes with Katniss. When her chest heaves, the camera moves. "
        "Notice also the strategic use of Dutch angles during the registration sequence—it communicates that the entire societal order is morally warped."
    )

    # ==========================================
    # SLIDE 4: Cinematography II - Shot Composition & Intimacy
    # ==========================================
    s4 = prs.slides.add_slide(blank_layout)
    add_bg(s4)
    add_header(s4, "Shot Composition", "Extreme Close-Ups vs. Depersonalized Crowds", "The visual friction between human vulnerability and totalitarian scale")

    c4_w = Inches(3.64)
    c4_h = Inches(5.0)

    add_card(s4, Inches(0.8), Inches(1.8), c4_w, c4_h, "Micro-Intimacy: Close-Ups", [
        ("Extreme Close-Ups (ECU)", "Tight focus on Katniss pinning Prim's collar, tucked shirt edges, and tremulous eyes."),
        ("The Finger Prick", "Macro-shot of the needle piercing flesh and blood stamping the ledger—subjugation made physical."),
        ("Swallowing & Breathing", "Macro-framing captures the physiological signals of primal terror before words are spoken."),
        ("Prim's Duck Tail Shirt", "Symbolic visual motif of childish vulnerability amidst an execution assembly.")
    ], badge="Micro Focus")

    add_card(s4, Inches(0.8) + c4_w + c_gap, Inches(1.8), c4_w, c4_h, "Macro-Spectacle: Wide Shots", [
        ("The Barricaded Pens", "High-angle panoramic bird's-eye views showing children regimented by age groups."),
        ("Depersonalized Grid", "Humans organized like inventory; highlights the totalitarian state's logistical efficiency."),
        ("The Justice Building", "Imposing monolithic facade dwarf the crowd, visually expressing unassailable state power."),
        ("Isolation in Multitudes", "Katniss stands surrounded by hundreds, yet compositionally framed in deep emotional solitude.")
    ], badge="Macro Scale")

    add_card(s4, Inches(0.8) + (c4_w + c_gap)*2, Inches(1.8), c4_w, c4_h, "Shallow Depth of Field (DoF)", [
        ("Rack Focus Technique", "Background crowds dissolve into blurred swarms, forcing intimate focus on Katniss and Gale."),
        ("Claustrophobic Tunnel", "Shallow focus narrows the world down to Katniss's sensory horizon; the outside world ceases."),
        ("The Glass Fishbowl", "Rack focus from the thousands of slips of paper to Effie's manicured hand dipping inside."),
        ("Psychological Subjectivity", "Pulls the spectator out of passive viewing into direct somatic identification.")
    ], badge="Depth of Field")

    add_speaker_notes(s4,
        "Here we examine the stark compositional contrast: macro wide shots versus micro extreme close-ups. "
        "The wide shots treat the citizens of District 12 as an undifferentiated mass—which is exactly how the Capitol views them. "
        "Conversely, Stern cuts to extreme close-ups: Prim's collar, the bead of blood on the registration paper, Katniss's eyes. "
        "This contrast insists on the sacred individuality of these children, rebelling visually against Capitol statistics."
    )

    # ==========================================
    # SLIDE 5: Color Palette & Lighting (Mise-en-Scène I)
    # ==========================================
    s5 = prs.slides.add_slide(blank_layout)
    add_bg(s5)
    add_header(s5, "Mise-en-Scène & Color", "Color Palette, Contrast & Naturalistic Lighting", "Visual dichotomy between District 12's soot and the Capitol's garish artifice")

    add_card(s5, Inches(0.8), Inches(1.8), c_w2, c_h2, "District 12: Desaturated Earth & Soot", [
        ("Color Grading", "Muted charcoal greys, dusty slate, faded denim, and coal-dust browns dominate the palette."),
        ("Appalachian Deprivation", "Inspired by Great Depression photography (Dorothea Lange, Walker Evans)—authentic coal country poverty."),
        ("Naturalistic Lighting", "Overcast diffused sunlight with cold ambient fill; absence of warm, inviting golden tones."),
        ("Texture & Wear", "Threadbare linen, hand-washed fabrics, and weathered timber walls convey multi-generational exhaustion.")
    ], badge="District 12 Aesthetic")

    add_card(s5, Inches(6.86), Inches(1.8), c_w2, c_h2, "Effie Trinket: Artificial Capitol Shock", [
        ("Garish Magenta & Powder Pink", "Effie's costume erupts like an alien organism against the drab, exhausted District crowd."),
        ("Porcelain & Powder Makeup", "Kabuki-like powdered white face mask, synthetic blonde wig, and sculpted floral headpiece."),
        ("Grotesque Consumption", "The Capitol's excess is portrayed not as glamorous, but as decadent, perverse, and predatory."),
        ("Symbolic Violence of Hue", "Bright color is not joy; in this visual system, hyper-saturated color represents violence and tyranny.")
    ], badge="Capitol Intrusion")

    add_speaker_notes(s5,
        "Color grading is a storytelling weapon in this sequence. Look at the two visual worlds colliding on stage. "
        "District 12 is rendered in muted earth tones—grays, washed-out blues, and browns reminiscent of Dust Bowl portraits. "
        "Then Effie Trinket walks onto the stage in shocking magenta, powdered white face, and artificial gold. "
        "Gary Ross uses this chromatic dissonance to make the Capitol feel profoundly grotesque and predatory. "
        "Brightness in this film does not signify hope; it signifies imperial brutality."
    )

    # ==========================================
    # SLIDE 6: Costume, Props & Set Design (Mise-en-Scène II)
    # ==========================================
    s6 = prs.slides.add_slide(blank_layout)
    add_bg(s6)
    add_header(s6, "Mise-en-Scène & Design", "Costuming, Props, and Spatial Architecture", "Every physical object and texture articulates the mechanics of oppression")

    add_card(s6, Inches(0.8), Inches(1.8), c3_w, c3_h, "Costumes of the Reaping", [
        ("District 'Sunday Best'", "Stiff, faded collars, patched dresses, and scrubbed boots; tragic dignity of the poor."),
        ("Prim's Ducktail Hem", "Untucked blouse tail signals childhood innocence, fragility, and unreadiness for violence."),
        ("Peacekeeper Uniforms", "Pristine, faceless white tactical armor, dark helmets, heavy combat boots—faceless stormtroopers."),
        ("Visual Apartheid", "Instant visual separation between the armed imperial enforcers and the vulnerable civilians.")
    ], badge="Costume Design")

    add_card(s6, Inches(0.8) + c3_w + c_gap, Inches(1.8), c3_w, c3_h, "Symbolic Props", [
        ("The Blood Ledger Needle", "A mechanical puncture that treats children as state livestock stamped into an index."),
        ("The Glass Reaping Bowls", "Sleek, transparent spherical bowls containing thousands of death lottery slips."),
        ("The Mockingjay Pin", "Subtle golden token given to Katniss earlier—seeds the rebellion's acoustic talisman."),
        ("The Giant Capitol Displays", "High-tech jumbo projection screens juxtaposed against crumbling brick facades.")
    ], badge="Props & Artifacts")

    add_card(s6, Inches(0.8) + (c3_w + c_gap)*2, Inches(1.8), c3_w, c3_h, "Spatial Architecture & Sets", [
        ("The Town Square Pen", "Barbed wire corrals and metal barricades funnel youth like slaughterhouse chutes."),
        ("The Justice Building Stage", "Elevated platform creates a theatrical proscenium arch for a murder spectacle."),
        ("The Boundary Lines", "Armed Peacekeeper cordons divide children from weeping mothers and helpless fathers."),
        ("Panoptic Surveillance", "Cameras broadcast the crowd's terror live back to the Capitol for audience ratings.")
    ], badge="Set Architecture")

    add_speaker_notes(s6,
        "Mise-en-scene is the art of telling the story through what is placed before the camera. "
        "Notice the tragic detail of the children wearing their 'Sunday best' clothes—clean, ironed, but worn threadbare. "
        "The glass reaping bowls on the stage are sleek, modern, and transparent—a stark contrast to the rough timber and rust of District 12. "
        "And look at the barricades: the square is physically partitioned into holding pens. "
        "The architecture itself is an instrument of psychological terror."
    )

    # ==========================================
    # SLIDE 7: Sound Design & Auditory Subjectivity
    # ==========================================
    s7 = prs.slides.add_slide(blank_layout)
    add_bg(s7)
    add_header(s7, "Sound Design", "Audio Subjectivity & The Power of Dead Silence", "Sound design switches between oppressive atmosphere and internal panic")

    add_card(s7, Inches(0.8), Inches(1.8), c3_w, c3_h, "High Frequency Tinnitus", [
        ("The Acoustic Shock Wave", "When 'Primrose Everdeen' is called, diegetic sound instantly drops out, replaced by a high-pitched ring."),
        ("Physiological Trauma", "Replicates acoustic blast trauma and sudden panic attack vertigo in the human nervous system."),
        ("Severing Reality", "The external world is muted; the audience is locked directly inside Katniss's cognitive paralysis."),
        ("Sonic Isolation", "Effie's voice becomes an unintelligible underwater drone beneath the piercing acoustic frequency.")
    ], badge="Auditory Trauma")

    add_card(s7, Inches(0.8) + c3_w + c_gap, Inches(1.8), c3_w, c3_h, "Atmospheric Diegetic Sound", [
        ("Industrial Machinery", "Heavy coal train rumbles, metallic sirens, and clattering Peacekeeper rifles build dread."),
        ("The Collective Silence", "Hundreds of people gather in almost total silence; muted footsteps on gravel convey heavy doom."),
        ("The Needle Click", "The amplified tactile snap of the finger-prick needle punctuates the quiet morning."),
        ("Muffled Weeping", "Soft maternal whimpers in the crowd suppressed by fear of immediate Peacekeeper retribution.")
    ], badge="Diegetic Texture")

    add_card(s7, Inches(0.8) + (c3_w + c_gap)*2, Inches(1.8), c3_w, c3_h, "The Sonic Rupture", [
        ("The Screamed Volunteer", "'I volunteer! I volunteer as tribute!' breaks the deafening silence like an explosion."),
        ("Sudden Sonic Snapback", "The world roars back to life: crowd gasp, Peacekeeper armor shifts, Prim's screaming wails."),
        ("Somatic Re-entry", "Gary Ross uses the audio snapback to propel the sequence from catatonia into desperate physical action."),
        ("Contrast as Impact", "Proves that silence and subtraction are infinitely more powerful than bombastic musical scoring.")
    ], badge="Dynamic Rupture")

    add_speaker_notes(s7,
        "The sound design in this scene is a textbook masterclass in auditory subjectivity. "
        "Notice how Gary Ross and supervising sound editor Lon Bender handle the moment Effie reads Prim's name. "
        "Instead of swelling melodramatic strings, they strip away ALL environmental audio and introduce a piercing high-frequency tone. "
        "This mimics acute sensory shock. Katniss cannot hear Effie; she cannot hear the crowd; she only hears her own adrenaline. "
        "When Katniss finally screams 'I volunteer!', the environmental sound crashes back with overwhelming physical impact."
    )

    # ==========================================
    # SLIDE 8: Musical Score & Contrast (James Newton Howard)
    # ==========================================
    s8 = prs.slides.add_slide(blank_layout)
    add_bg(s8)
    add_header(s8, "Musical Score", "Music as Contrast: Propaganda Anthem vs. Elegy", "James Newton Howard's score navigates totalitarian bombast and intimate grief")

    add_card(s8, Inches(0.8), Inches(1.8), c_w2, c_h2, "The Capitol Propaganda Anthem: 'Horn of Plenty'", [
        ("Brass Fanfares & Martial Rhythm", "Triumphant, pompous brass fanfares accompany the Capitol propaganda film narrated by President Snow."),
        ("Synthetic Patriotism", "Engineered to project grandeur, historical inevitability, and imperial pride over 'The Dark Days'."),
        ("Auditory Irony", "Plays over images of slaughtered citizens and starving coal miners, highlighting Orwellian doublespeak."),
        ("Emotional Alienation", "The music repulses the viewer because its triumphant tone mocks the mourning people standing below the screens.")
    ], badge="The State Theme")

    add_card(s8, Inches(6.86), Inches(1.8), c_w2, c_h2, "The Volunteer Elegy: 'Rue's Farewell' / Lament", [
        ("Mournful Acoustic Strings", "Sparse cello, solo violin, and ambient drone replace the martial fanfare after the volunteer."),
        ("Folk & Celtic Roots", "Echoes Appalachian folk laments, connecting Katniss to her deep ancestral soil and cultural identity."),
        ("Subversion of Heroism", "This is not triumphant action-hero music; it sounds like a funeral dirge for a girl walking to the gallows."),
        ("Spiritual Defiance", "Underpins the crowd's silent respect as Katniss is escorted up the wooden stairs toward the microphone.")
    ], badge="The Mourning Elegy")

    add_speaker_notes(s8,
        "Composer James Newton Howard uses musical contrast to underline the ideological war in Panem. "
        "First, we hear the Capitol's propaganda march—grandiose brass horns, synthetic perfection, military pomp. "
        "It feels sickeningly out of place in muddy District 12. "
        "Then, when Katniss steps forward, Howard doesn't write a triumphant superhero anthem. "
        "He writes a mournful, haunting Appalachian folk lament. "
        "Her sacrifice is framed not as an adventure, but as a ritual slaughter."
    )

    # ==========================================
    # SLIDE 9: Editing & Pacing - Temporal Elasticity
    # ==========================================
    s9 = prs.slides.add_slide(blank_layout)
    add_bg(s9)
    add_header(s9, "Editing & Rhythm", "Editing & Pacing: Expanding Time in Moments of Crisis", "How editors Stephen Mirrione and Juliette Welfling modulate psychological tempo")

    add_card(s9, Inches(0.8), Inches(1.8), c3_w, c3_h, "Slow-Motion Dilation", [
        ("Stretched Seconds", "Prim walking down the central aisle is rendered in agonizing slow-motion."),
        ("Psychological Clock", "Reflects how traumatic shock alters human time perception—seconds feel like agonizing minutes."),
        ("Hyper-Focused Details", "The camera lingers on Prim's trembling knees, untucked shirt hem, and wide petrified eyes."),
        ("The Longest Walk", "Transforms a 20-foot walk to the stage into a ceremonial journey to an altar.")
    ], badge="Time Expansion")

    add_card(s9, Inches(0.8) + c3_w + c_gap, Inches(1.8), c3_w, c3_h, "Rapid Cross-Cutting", [
        ("Triangular Montage", "Rapid intercutting between: (1) Prim in the aisle, (2) Katniss trapped in line, (3) Gale's helpless reaction."),
        ("Kinetic Collision", "Accelerating cut frequency creates escalating panic as Katniss breaks free from the barricade."),
        ("Spatial Geography", "Cross-cutting establishes the impassable barrier of Peacekeepers standing between the sisters."),
        ("Visceral Climax", "Reaches maximum cut speed at the exact instant Katniss collides with the guard cordon.")
    ], badge="Cross-Cutting")

    add_card(s9, Inches(0.8) + (c3_w + c_gap)*2, Inches(1.8), c3_w, c3_h, "The Rhythm of Relief & Terror", [
        ("False Sense of Relief", "Brief pause after Effie opens the envelope makes the audience hold their breath for a split second."),
        ("The Sudden Drop", "Effie's cheerful inflection on 'Primrose Everdeen' acts as an instantaneous narrative landmine."),
        ("Rhythmic Snap to Chaos", "Smooth editing gives way to frenetic, disorienting cuts during Katniss and Prim's embrace."),
        ("Pacing Contrast", "Followed by prolonged static takes on the stage as Katniss confronts the District crowd.")
    ], badge="Rhythmic Structure")

    add_speaker_notes(s9,
        "Editing in cinema controls emotional breathing. In the Reaping scene, editors Stephen Mirrione and Juliette Welfling "
        "use what film theorists call 'temporal elasticity'—the expanding and compressing of perceived time. "
        "Notice how long it takes Prim to walk from her age group to the stage. It is shot at high frame rate and edited with slow-motion dilation. "
        "To Katniss, every step Prim takes is an eternity. "
        "Then, as Katniss breaks through the crowd, the cut rate accelerates rapidly, shifting from suspended dread into frantic kinetic desperation."
    )

    # ==========================================
    # SLIDE 10: Acting, Performance & Micro-Expressions
    # ==========================================
    s10 = prs.slides.add_slide(blank_layout)
    add_bg(s10)
    add_header(s10, "Performance & Blocking", "Actor Blocking & Micro-Expressions", "Jennifer Lawrence, Willow Shields, and Elizabeth Banks: Subtext in physical stillness")

    add_card(s10, Inches(0.8), Inches(1.8), c3_w, c3_h, "Katniss (Jennifer Lawrence)", [
        ("Hyperventilating Suppression", "Rapid, shallow breathing held back behind clamped jaws to maintain stoic defiance."),
        ("Instinctual Surge", "Zero hesitation between hearing Prim's name and screaming her volunteer pledge—pure animal maternal instinct."),
        ("Refusal to Weep on Stage", "Forced composure under Effie's microphone; she refuses to give the Capitol camera tears for entertainment."),
        ("Physical Guarding", "Using her entire body as an impenetrable biological shield wrapping around Primrose.")
    ], badge="The Protector")

    add_card(s10, Inches(0.8) + c3_w + c_gap, Inches(1.8), c3_w, c3_h, "Primrose (Willow Shields)", [
        ("Catatonic Disbelief", "Glazed, immobile shock before realizing her single entry slip was drawn against astronomical odds."),
        ("The Somatic Collapse", "Her legs wobble in the aisle; regression into childlike helplessness requiring Gale to carry her away."),
        ("Frantic Clawing", "Desperate physical clinging to Katniss's waist, screaming 'No! Katniss, no!' in primal terror."),
        ("Pure Vulnerability", "Unshielded emotional exposure that makes Katniss's intervention morally imperative.")
    ], badge="The Sacrificial Lamb")

    add_card(s10, Inches(0.8) + (c3_w + c_gap)*2, Inches(1.8), c3_w, c3_h, "Effie Trinket (Elizabeth Banks)", [
        ("Chirpy Sociopathy", "Sing-song cadence delivering lethal death sentences with the tone of an airline hostess or game-show host."),
        ("Subtle Micro-Hesitation", "A fleeting flicker of unease in her eyes when Katniss volunteers—the first crack in Capitol conditioning."),
        ("Applause Demand", "'Now, smile!'—demands manufactured cheerfulness from a starving, grieving public."),
        ("The Commodified Mask", "Physical embodiment of a society so sheltered and superficial it cannot comprehend real human suffering.")
    ], badge="The Capitol Emcee")

    add_speaker_notes(s10,
        "Look at the acting choices here. Jennifer Lawrence's performance is defined by physical restraint breaking into violent action. "
        "Notice her throat when she stands on stage: she is fighting every natural impulse to sob because she knows Capitol cameras are broadcasting her face. "
        "Willow Shields plays Prim with an authentic 12-year-old somatic collapse. "
        "And Elizabeth Banks plays Effie with terrifying chirpiness. Notice that tiny split-second pause when Effie realizes what Katniss has done—"
        "it's an incredible beat of micro-acting where human horror briefly threatens to penetrate her porcelain makeup."
    )

    # ==========================================
    # SLIDE 11: The Climax - The Three-Finger Salute & Defiance
    # ==========================================
    s11 = prs.slides.add_slide(blank_layout)
    add_bg(s11)
    add_header(s11, "Climactic Defiance", "The Three-Finger Salute & The Rejection of Applause", "How cinematography and blocking turn state ceremony into collective revolt")

    add_card(s11, Inches(0.8), Inches(1.8), c_w2, c_h2, "The Refusal of Applause", [
        ("Effie's Coercive Prompt", "Effie enthusiastically demands: 'Happy Hunger Games! Let's have a big round of applause for our newest tribute!'"),
        ("The Deafening Void", "Total, absolute silence from thousands of miners and families; nobody claps, nobody cheers."),
        ("Cinematic Framing of Silence", "The camera pans across solemn, stone-faced coal miners with coal dust etched into their skin."),
        ("The Power of Negation", "Silence becomes active rebellion: District 12 denies the Capitol its required celebratory performance.")
    ], badge="Passive Resistance")

    add_card(s11, Inches(6.86), Inches(1.8), c_w2, c_h2, "The Three-Finger Gesture & Cinematic Echo", [
        ("Gesture of Reverence", "Touching three middle fingers to the mouth and raising them high—District 12's sacred sign of respect, admiration, and farewell."),
        ("Wave of Defiance", "First an old miner raises his arm, followed by hundreds of hands rising into the sky in unison."),
        ("Low-Angle Hero Shot", "Low-angle framing under Katniss as she beholds her community honoring her sacrifice, elevating her to a mythic figure."),
        ("Foreshadowing the Revolution", "Transforms Katniss from an anonymous hunter into the living symbol and future spark of Panem's rebellion.")
    ], badge="Active Symbolism")

    add_speaker_notes(s11,
        "This is the thematic and cinematic climax of the sequence. "
        "When Effie asks for applause, District 12 gives her absolute, crushing silence. "
        "In totalitarian film analysis, the denial of compliance is the first step of revolution. "
        "Then comes the three-finger salute. Notice the blocking: it starts with a single elderly miner, then ripples across the crowd like a wave. "
        "Tom Stern frames this with upward-tilted camera angles, turning a beaten-down workforce into a united front of moral superiority. "
        "Katniss has not even left for the Capitol yet, but the seed of the Mockingjay revolution has already been planted."
    )

    # ==========================================
    # SLIDE 12: Technical Breakdown Table (Film Techniques Summary)
    # ==========================================
    s12 = prs.slides.add_slide(blank_layout)
    add_bg(s12)
    add_header(s12, "Summary Matrix", "Comprehensive Film Techniques Matrix", "Cross-referencing technical execution with narrative and thematic impact")

    # Table layout
    t_left = Inches(0.8)
    t_top = Inches(1.8)
    t_width = Inches(11.73)
    t_height = Inches(4.9)

    rows, cols = 7, 4
    table_shape = s12.shapes.add_table(rows, cols, t_left, t_top, t_width, t_height)
    table = table_shape.table

    # Column widths
    table.columns[0].width = Inches(2.3)
    table.columns[1].width = Inches(3.0)
    table.columns[2].width = Inches(3.4)
    table.columns[3].width = Inches(3.03)

    headers = ["Technique Category", "Specific Implementation", "Psychological / Narrative Effect", "Thematic Function"]
    for i, h in enumerate(headers):
        cell = table.cell(0, i)
        cell.fill.solid()
        cell.fill.fore_color.rgb = CARD_BG
        p = cell.text_frame.paragraphs[0]
        p.text = h
        p.font.bold = True
        p.font.size = Pt(12)
        p.font.color.rgb = ACCENT_GOLD
        p.font.name = "Arial"

    data = [
        ("Cinematography", "Handheld camera / Shaky-cam & Dutch tilts", "Disorientation, somatic anxiety, raw immediacy", "Documentary realism; rejects Hollywood polish"),
        ("Framing & Scale", "Extreme Close-Ups (blood, eyes) vs Wide pens", "Intimacy of pain contrasted with bureaucratic scale", "Human individuality vs. totalitarian dehumanization"),
        ("Color Grading", "Desaturated earthy tones vs. Effie's magenta", "Harsh rural poverty disrupted by alien Capitol luxury", "Visual critique of imperial consumerism & decadence"),
        ("Sound Design", "Audio dropout & high-frequency tinnitus ring", "Internalized trauma, adrenaline shock, subjective panic", "Auditory isolation of the individual in crisis"),
        ("Musical Score", "Propaganda fanfare vs. mournful folk strings", "Rejection of manufactured state celebration", "Mourning ritual; death march rather than heroic triumph"),
        ("Editing & Time", "Slow-motion dilation & frantic cross-cutting", "Perceived time dilation during life-altering trauma", "Suspension of destiny before inevitable sacrifice")
    ]

    for row_idx, row_data in enumerate(data, start=1):
        for col_idx, cell_value in enumerate(row_data):
            cell = table.cell(row_idx, col_idx)
            cell.fill.solid()
            # Alternate row shades
            cell.fill.fore_color.rgb = RGBColor(26, 32, 44) if row_idx % 2 == 0 else RGBColor(20, 26, 38)
            p = cell.text_frame.paragraphs[0]
            p.text = cell_value
            p.font.size = Pt(10)
            p.font.color.rgb = TEXT_WHITE if col_idx == 0 else TEXT_MUTED
            p.font.name = "Arial"
            if col_idx == 0:
                p.font.bold = True

    add_speaker_notes(s12,
        "This synthesis matrix brings all elements together into a cohesive academic and cinematic framework. "
        "Notice how every technical department—cinematography, lighting, costume, audio, score, and editing—"
        "was unified under a single directorial vision: to make the spectator feel the terror, the poverty, and the moral outrage of this totalitarian ceremony. "
        "No technique is used simply for flair; every choice serves the narrative friction between human love and authoritarian violence."
    )

    # ==========================================
    # SLIDE 13: Conclusion & Cinematic Legacy
    # ==========================================
    s13 = prs.slides.add_slide(blank_layout)
    add_bg(s13)
    add_header(s13, "Conclusion & Impact", "Cinematic Legacy & Key Takeaways", "Why Gary Ross's Reaping sequence remains a masterclass in film direction")

    add_card(s13, Inches(0.8), Inches(1.8), c3_w, c3_h, "Emotional Authenticity", [
        ("Subversion of YA Tropes", "Grounds fantasy fiction in visceral social realism and historical labor tragedy."),
        ("Somatic Storytelling", "Forces the audience to physically experience panic through camera shake and audio dropouts."),
        ("Character Establishment", "Defines Katniss Everdeen instantly not as an ideological rebel, but as a fiercely protective sister.")
    ], badge="Realism")

    add_card(s13, Inches(0.8) + c3_w + c_gap, Inches(1.8), c3_w, c3_h, "Technical Synergy", [
        ("Cohesive Craft", "Camera, color, editing, costume, and sound all work in disciplined harmony to build tension."),
        ("Minimalist Restraint", "Knows when to withhold music, when to use dead silence, and when to cut away from spectacle."),
        ("Framing Ideology", "Every angle explicitly articulates the balance of power between subjugator and subjugated.")
    ], badge="Craftsmanship")

    add_card(s13, Inches(0.8) + (c3_w + c_gap)*2, Inches(1.8), c3_w, c3_h, "Core Film Takeaways", [
        ("Silence is Weaponized", "The most impactful cinematic moments are frequently defined by absence rather than noise."),
        ("Contrast Drives Meaning", "Effie's magenta vs District 12's soot creates instant thematic clarity without exposition."),
        ("Subjectivity Over Spectacle", "Staying locked to the protagonist's senses elevates public drama into personal myth.")
    ], badge="Directorial Lessons")

    add_speaker_notes(s13,
        "In conclusion, the Reaping scene in 'The Hunger Games' endures as a masterclass in narrative tension and cinematic technique. "
        "By prioritizing subjective experience over objective spectacle, Gary Ross and his team achieved an immediate emotional resonance "
        "that set the foundation for the entire four-film franchise. "
        "For students and practitioners of film, it serves as the ultimate study in using camera movement, silence, color contrast, "
        "and temporal pacing to convey the human soul under pressure. Thank you."
    )

    # Save presentation
    output_path = "/workspace/The_Hunger_Games_Reaping_Scene_Film_Techniques.pptx"
    prs.save(output_path)
    print(f"Presentation saved successfully to: {output_path}")
    return output_path

if __name__ == "__main__":
    create_deck()
