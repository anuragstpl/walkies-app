# Walkies' icon: a happy dog's face with a lead curling off it, on park green.
import cairosvg

BG = "#7CBF5A"

def art(scale=1.0, mono=False):
    s = scale
    X = lambda v: 512 + (v - 512) * s
    W = lambda v: v * s
    ink = "#ffffff" if mono else "#21402B"
    p = []
    lead = "#ffffff" if mono else "#E4572E"
    p.append(f'<path d="M{X(560)} {X(760)} C{X(700)} {X(840)} {X(860)} {X(760)} {X(830)} {X(620)} C{X(810)} {X(520)} {X(700)} {X(520)} {X(720)} {X(420)}" fill="none" stroke="{lead}" stroke-width="{W(30)}" stroke-linecap="round"/>')
    head = "#ffffff" if mono else "#C9873E"
    ear = "#ffffff" if mono else "#7A4A22"
    p.append(f'<ellipse cx="{X(330)}" cy="{X(420)}" rx="{W(80)}" ry="{W(150)}" fill="{ear}" transform="rotate(18 {X(330)} {X(420)})"/>')
    p.append(f'<ellipse cx="{X(694)}" cy="{X(420)}" rx="{W(80)}" ry="{W(150)}" fill="{ear}" transform="rotate(-18 {X(694)} {X(420)})"/>')
    p.append(f'<circle cx="{X(512)}" cy="{X(500)}" r="{W(230)}" fill="{head}"/>')
    if not mono:
        p.append(f'<ellipse cx="{X(512)}" cy="{X(600)}" rx="{W(130)}" ry="{W(100)}" fill="#F3E3C8"/>')
        p.append(f'<circle cx="{X(430)}" cy="{X(460)}" r="{W(26)}" fill="{ink}"/><circle cx="{X(594)}" cy="{X(460)}" r="{W(26)}" fill="{ink}"/>')
        p.append(f'<ellipse cx="{X(512)}" cy="{X(560)}" rx="{W(44)}" ry="{W(32)}" fill="{ink}"/>')
        p.append(f'<path d="M{X(470)} {X(620)} Q{X(512)} {X(660)} {X(554)} {X(620)}" fill="none" stroke="{ink}" stroke-width="{W(14)}" stroke-linecap="round"/>')
        p.append(f'<path d="M{X(500)} {X(640)} Q{X(512)} {X(700)} {X(530)} {X(640)}" fill="#E85D8A"/>')
        p.append(f'<rect x="{X(380)}" y="{X(700)}" width="{W(264)}" height="{W(40)}" rx="{W(20)}" fill="#E4572E"/>')
    return "".join(p)

def svg(body, bg=None):
    b = f'<rect width="1024" height="1024" fill="{bg}"/>' if bg else ""
    return f'<svg xmlns="http://www.w3.org/2000/svg" width="1024" height="1024" viewBox="0 0 1024 1024">{b}{body}</svg>'

files = {"icon.svg": svg(art(1.05), BG), "icon-fg.svg": svg(art(0.74)), "icon-bg.svg": svg("", BG), "icon-mono.svg": svg(art(0.74, mono=True))}
for name, content in files.items():
    open(name, "w").write(content)
    cairosvg.svg2png(bytestring=content.encode(), write_to=name.replace(".svg", ".png"), output_width=1024, output_height=1024)
cairosvg.svg2png(bytestring=files["icon.svg"].encode(), write_to="play-icon-512.png", output_width=512, output_height=512)
print("ok")
