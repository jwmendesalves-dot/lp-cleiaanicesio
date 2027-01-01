# Builds the static site from data/imoveis.json: index.html + imoveis/<slug>/index.html
# (one shareable page per property, each with its own WhatsApp/Open Graph preview).
# Run: python3 build.py   (BASE env var = public URL of the site, with trailing slash)
import html, json, os, re, shutil
from urllib.parse import quote

BASE = os.environ.get("BASE", "https://cleiaanicesio.com.br/")
WA = "5565999457413"
ROOT = os.path.dirname(os.path.abspath(__file__))
e = html.escape

def local_path(p):
    """CMS may save '/img/x.jpg' or a full URL; the site uses paths relative to its root."""
    p = (p or "").strip()
    if p.startswith(BASE):
        p = p[len(BASE):]
    return p.lstrip("/")


MARK = os.path.join(ROOT, "img", "marca", "elas-no-imovel.png")   # watermark "Elas no Imóvel" (white, transparent)
MARK_V = "m1"   # bump when the watermark look changes, so cached copies are redone


def precisa_marca(foto, i):
    """Photos sent through the panel (img/<slug>-<6 hex>.jpg|webp) never carry the watermark yet, so they always get it;
    ja_tem_marca only covers the older photos that came already marked."""
    return bool(re.search(r"img/[a-z0-9-]+-[0-9a-f]{6}\.(jpe?g|webp)$", foto or "")) or not i.get("ja_tem_marca")

assert precisa_marca("img/sobrado-riviera-ditalia-0188d3.jpg", {"ja_tem_marca": True})
assert not precisa_marca("img/riv_sala.webp", {"ja_tem_marca": True})
assert precisa_marca("img/riv_sala.webp", {"ja_tem_marca": False})


def web_image(p, mark=True):
    """Every listing photo gets a 1600px WebP copy in img/_web/ with the Elas no Imóvel watermark
    in the middle; the original upload stays untouched. mark=False when the photo already has it."""
    try:
        from PIL import Image, ImageOps, ImageFilter
    except ImportError:
        return p
    stem = os.path.splitext(os.path.basename(p))[0]
    out = os.path.join("img", "_web", f"{stem}-{MARK_V if mark else 'o'}.webp")
    src, dst = os.path.join(ROOT, p), os.path.join(ROOT, out)
    if os.path.exists(dst) and os.path.getmtime(dst) >= max(os.path.getmtime(src), os.path.getmtime(MARK)):
        return out
    os.makedirs(os.path.dirname(dst), exist_ok=True)
    im = ImageOps.exif_transpose(Image.open(src)).convert("RGB")
    im.thumbnail((1600, 1600), Image.LANCZOS)
    if mark:
        side = int(min(im.size) * .42)
        logo = Image.open(MARK).convert("RGBA").resize((side, side), Image.LANCZOS)
        a = logo.getchannel("A")
        pos = ((im.width - side) // 2, (im.height - side) // 2)
        # soft dark halo first so the white mark still reads on white walls
        halo = Image.new("RGBA", logo.size, (0, 0, 0, 0)); halo.putalpha(a.filter(ImageFilter.GaussianBlur(side / 120)).point(lambda v: v * .22))
        logo.putalpha(a.point(lambda v: v * .42))
        base = im.convert("RGBA"); base.alpha_composite(halo, pos); base.alpha_composite(logo, pos); im = base.convert("RGB")
    im.save(dst, "WEBP", quality=82, method=6)
    return out


assert local_path("/img/a.jpg") == "img/a.jpg" and local_path(BASE + "vid/b.mp4") == "vid/b.mp4"

def v(rel):
    """rel?v=<content hash>: Pages caches files for 10 min, so a changed file gets a new URL on every publish."""
    import hashlib
    return f"{rel}?v={hashlib.md5(open(os.path.join(ROOT, rel), 'rb').read()).hexdigest()[:8]}"


def num(v):
    """CMS numbers arrive as int/float or empty; show 160 not 160.0, keep text as typed."""
    if v in (None, ""):
        return ""
    if isinstance(v, float) and v.is_integer():
        v = int(v)
    return f"{v:,}".replace(",", ".") if isinstance(v, (int, float)) else str(v).strip()


def medidas(i):
    """The simple form fields (área, quartos, suítes, vagas, destaque) become the measurement row."""
    out = []
    if num(i.get("area")): out.append({"valor": f'{num(i["area"])} m²', "rotulo": "área", "k": "area"})
    for k, one, many in (("quartos", "quarto", "quartos"), ("suites", "suíte", "suítes"), ("vagas", "vaga", "vagas"), ("banheiros", "banheiro", "banheiros")):
        n = num(i.get(k))
        if n: out.append({"valor": n, "rotulo": one if n == "1" else many, "k": k})
    if (i.get("extra") or "").strip(): out.append({"valor": i["extra"].strip(), "rotulo": "", "k": "extra"})
    return out

assert num(160.0) == "160" and num(1500) == "1.500" and num(None) == ""

IMOVEIS = []
folder = os.path.join(ROOT, "data", "imoveis")
for fn in sorted(os.listdir(folder)):
    if not fn.endswith(".json"):
        continue
    i = json.load(open(os.path.join(folder, fn), encoding="utf-8"))
    if not i.get("publicado", True):
        continue
    i["slug"] = fn[:-5]
    i["status"] = i.get("status") or ("vendido" if i.get("vendido") else "disponivel")  # older files only have vendido
    i["vendido"] = i["status"] == "vendido"
    i.setdefault("preco_antigo", ""); i.setdefault("local", ""); i.setdefault("resumo", "")
    i["medidas"] = medidas(i)
    i["destaques"] = [l.strip(" -•\t") for l in (i.get("diferenciais") or "").splitlines() if l.strip(" -•\t")]
    i["fotos"] = [web_image(local_path(f), precisa_marca(f, i)) for f in (i.get("fotos") or []) if f]
    i["video"] = local_path(i.get("video"))
    assert i.get("titulo") and i["fotos"], f"imóvel sem título ou sem foto: {fn}"
    IMOVEIS.append(i)
IMOVEIS.sort(key=lambda i: (bool(i.get("vendido")), i.get("ordem") if isinstance(i.get("ordem"), (int, float)) else 99, i["titulo"]))

FONTS = ('<link rel="preconnect" href="https://fonts.googleapis.com"><link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>'
         '<link href="https://fonts.googleapis.com/css2?family=Geist:wght@300..700&family=Newsreader:opsz,wght@6..72,400;6..72,500&display=swap" rel="stylesheet">')
WA_SVG = '<svg viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d="M17.5 14.4c-.3-.1-1.7-.8-2-.9-.3-.1-.5-.1-.7.1-.2.3-.8.9-.9 1.1-.2.2-.3.2-.6.1-.3-.1-1.2-.5-2.3-1.4-.9-.8-1.4-1.7-1.6-2-.2-.3 0-.5.1-.6l.4-.5c.1-.2.2-.3.3-.5.1-.2 0-.4 0-.5l-.9-2.2c-.2-.6-.5-.5-.7-.5h-.6c-.2 0-.5.1-.8.4-.3.3-1 1-1 2.4s1 2.8 1.2 3c.1.2 2 3.1 4.9 4.3.7.3 1.2.5 1.6.6.7.2 1.3.2 1.8.1.6-.1 1.7-.7 1.9-1.4.2-.7.2-1.3.2-1.4-.1-.1-.3-.2-.6-.3M12 21.8c-1.8 0-3.5-.5-5-1.4l-.4-.2-3.7 1 1-3.6-.2-.4C2.7 15.6 2.2 13.8 2.2 12 2.2 6.6 6.6 2.2 12 2.2c2.6 0 5.1 1 6.9 2.9 1.8 1.8 2.9 4.3 2.9 6.9 0 5.4-4.4 9.8-9.8 9.8m8.4-18.2C18.1 1.3 15.2 0 12 0 5.4 0 .1 5.4.1 12c0 2.1.6 4.2 1.6 6L0 24l6.2-1.6c1.8 1 3.8 1.5 5.8 1.5 6.6 0 12-5.4 12-12 0-3.2-1.2-6.2-3.6-8.4"/></svg>'
KEY = '<svg class="key" viewBox="0 0 24 24" aria-hidden="true"><g fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"><circle cx="7.5" cy="12" r="3.5"/><path d="M11 12h10M17 12v3M20 12v2.5"/></g></svg>'
ARROW = '<svg viewBox="0 0 24 24" aria-hidden="true"><path fill="none" stroke="currentColor" stroke-width="1.6" d="M5 12h14M13 6l6 6-6 6"/></svg>'


def wa(msg):
    return f"https://wa.me/{WA}?text={quote(msg)}"


def og_name(i):
    return f"og/{i['slug']}.jpg"


def head(title, desc, og, url, depth):
    p = "../" * depth
    return f'''<!DOCTYPE html>
<html lang="pt-BR">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<title>{e(title)}</title>
<meta name="description" content="{e(desc)}">
<meta name="robots" content="noindex">
<meta property="og:type" content="website">
<meta property="og:title" content="{e(title)}">
<meta property="og:description" content="{e(desc)}">
<meta property="og:image" content="{BASE}{og}">
<meta property="og:image:width" content="1200">
<meta property="og:image:height" content="630">
<meta property="og:url" content="{url}">
<meta name="theme-color" content="#fbfaf8">
{FONTS}
<link rel="stylesheet" href="{p}{v('scrollcraft.css')}">
<link rel="stylesheet" href="{p}{v('site.css')}">
</head>'''


def nav(depth):
    p = "../" * depth
    return f'''<header class="bar" data-bar>
  <a class="mark" href="{p or './'}">Cléia Anicésio<small>Negócios imobiliários</small></a>
  <nav aria-label="Seções"><a href="{p}#imoveis">Imóveis</a><a href="{p}#vender">Vender meu imóvel</a><a href="{p}#sobre">Sobre</a><a href="{p}#contato">Contato</a></nav>
  <a class="btn btn--sm" href="{wa('Olá, Cléia! Vim pelo seu site.')}" target="_blank" rel="noopener">{WA_SVG}<span>Falar no WhatsApp</span></a>
</header>'''


def media(i, p, cls=""):
    """Property video (muted loop, plays in view) with its first photo as poster, or just the photo."""
    foto = p + i["fotos"][0]
    if i.get("video"):
        return f'<video class="{cls}" muted loop playsinline preload="none" poster="{foto}" data-src="{p}{i["video"]}" aria-label="Vídeo: {e(i["titulo"])}"></video>'
    return f'<img class="{cls}" src="{foto}" alt="{e(i["titulo"])}" loading="lazy">'


def label(i):
    """The one label schema every property uses."""
    # área, quartos, suítes and vagas always together; the destaque only takes a free 4th slot
    sel = ([x for x in i["medidas"] if x.get("k") in ("area", "quartos", "suites", "vagas")] + [x for x in i["medidas"] if x.get("k") == "extra"])[:4]
    m = " · ".join(x["valor"] if x["rotulo"] in ("", "área") else f'{x["valor"]} {x["rotulo"]}' for x in sel)
    antigo = f'<s>{e(i["preco_antigo"])}</s>' if i.get("preco_antigo") else ""
    preco = '<p class="lab-price lab-sold">Vendido</p>' if i.get("vendido") else f'<p class="lab-price">{antigo}{e(i["preco"])}</p>'
    ref = f'{e(i["codigo"])} · ' if i.get("codigo") else ""
    return (f'<p class="lab-kind">{ref}{e(i["tipo"])} · {e(i["local"])}</p>'
            f'<h3 class="lab-title">{e(i["titulo"])}</h3>'
            f'<p class="lab-meas">{e(m)}</p>'
            + preco)


def share_attrs(i, p):
    return (f'data-share data-url="{BASE}imoveis/{i["slug"]}/" data-title="{e(i["titulo"])}" '
            f'data-price="{e(i["preco"])}" data-desc="{e(i["resumo"])}" data-img="{p}{og_name(i)}"')


def faixa(i):
    st = i.get("status", "disponivel")
    return f'<span class="faixa faixa--{st}">{"Vendido" if st == "vendido" else "Reservado"}</span>' if st in ("vendido", "reservado") else ""


def interesse(i):
    ref = f'{i["codigo"]} – ' if i.get("codigo") else ""
    return wa(f"Olá, Cléia! Tenho interesse no imóvel {ref}{i['titulo']}: {BASE}imoveis/{i['slug']}/")


def card(i, p):
    acts = "" if i.get("vendido") else (f'<a class="link link--quiet" href="{interesse(i)}" target="_blank" rel="noopener">WhatsApp</a>'
                                        f'<button type="button" class="link link--quiet" {share_attrs(i, p)}>Enviar a um cliente</button>')
    return f'''<article class="prop" data-tipo="{e(i["tipo"])}" data-slug="{i["slug"]}">
        <a class="prop-media" href="{p}imoveis/{i["slug"]}/">{media(i, p)}{faixa(i)}</a>
        <div class="prop-label">{label(i)}</div>
        <div class="prop-acts"><a class="link" href="{p}imoveis/{i["slug"]}/">{KEY} Ver imóvel</a>{acts}</div>
      </article>'''

_t = {"titulo": "T", "tipo": "Venda", "local": "L", "preco": "R$ 9", "preco_antigo": "R$ 10", "medidas": [], "vendido": True, "slug": "t", "resumo": "", "fotos": ["x.webp"]}
assert "Vendido" in label(_t) and "R$ 9" not in label(_t) and "R$ 10" not in label(_t) and "data-share" not in card(_t, "")
# card shows área, quartos, suítes and vagas together; the destaque only fills a free 4th slot
_m = {"area": 170, "quartos": 4, "suites": 3, "vagas": 2, "banheiros": 5, "extra": "Placas solares"}
_c = {**_t, "vendido": False, "status": "disponivel", "medidas": medidas(_m), "codigo": "CA-002"}
assert "170 m² · 4 quartos · 3 suítes · 2 vagas" in label(_c) and "Placas" not in label(_c) and "banheiro" not in label(_c)
assert "Piscina" in label({**_c, "medidas": medidas({"area": 90, "vagas": 1, "extra": "Piscina"})})
assert "5 banheiros" in " ".join(x["valor"] + " " + x["rotulo"] for x in medidas(_m))
# reference code on the card and in the WhatsApp message
assert "CA-002" in card(_c, "") and "CA-002" in card(_c, "").split("wa.me")[1]
# status: reservado keeps price and WhatsApp with a Reservado ribbon; vendido gets the ribbon, no WhatsApp
_r = card({**_c, "status": "reservado"}, "")
assert 'class="faixa' in _r and "Reservado" in _r and "R$ 9" in _r and "wa.me" in _r
_v = card({**_c, "status": "vendido", "vendido": True}, "")
assert "faixa" in _v and "wa.me" not in _v


SHARE_DIALOG = f'''<dialog class="share" id="share" aria-labelledby="share-t">
  <div class="share-in">
    <p class="share-k" id="share-t">Assim o cliente recebe no WhatsApp</p>
    <div class="bubble">
      <div class="bubble-card"><img alt="" data-s-img><div><b data-s-title></b><span data-s-desc></span><small data-s-host></small></div></div>
      <p class="bubble-text" data-s-text></p>
    </div>
    <div class="share-acts">
      <a class="btn" data-s-send target="_blank" rel="noopener">{WA_SVG}<span>Enviar pelo WhatsApp</span></a>
      <button type="button" class="link" data-s-copy>Copiar link</button>
      <button type="button" class="link link--quiet" data-s-close>Fechar</button>
    </div>
  </div>
</dialog>'''


CHAT_SVG = '<svg viewBox="0 0 24 24" aria-hidden="true"><path fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round" d="M4 19.5l1.2-3.6A7.5 7.5 0 1 1 8.4 19z"/></svg>'
CLIP_SVG = '<svg viewBox="0 0 24 24" aria-hidden="true"><g fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><rect x="5" y="4.5" width="14" height="16" rx="2"/><path d="M9 4.5h6v2.5H9zM9 11h6M9 15h6"/></g></svg>'
EXIT_DIALOG = f'''<dialog class="share exit" id="exit" aria-labelledby="exit-t">
  <div class="share-in">
    <p class="exit-t" id="exit-t">Ainda não encontrou o imóvel ideal?</p>
    <p class="exit-p">Posso ajudar você a encontrar a melhor oportunidade!</p>
    <p class="exit-p">Escolha como prefere ser atendido:</p>
    <div class="exit-acts">
      <a class="btn" href="{wa('Olá, Cléia! Estava no seu site e ainda não encontrei o imóvel ideal. Pode me ajudar?')}" target="_blank" rel="noopener" data-x-go>{CHAT_SVG}<span>Falar com a Cléia pelo WhatsApp</span></a>
      <button type="button" class="btn btn--ghost" data-x-form aria-expanded="false" aria-controls="exit-f">{CLIP_SVG}<span>Quero receber um contato</span></button>
      <form id="exit-f" class="exit-f" hidden novalidate action="javascript:void 0">
        <p class="exit-note">Preencha seus dados e eu mesma entrarei em contato com você.</p>
        <label class="fld">Nome<input name="nome" autocomplete="name" required></label>
        <label class="fld">Telefone / WhatsApp<input name="tel" type="tel" inputmode="tel" autocomplete="tel" required placeholder="(65) 99999-9999"></label>
        <fieldset><legend>O que você deseja?</legend>
          <label><input type="radio" name="obj" value="comprar" checked><span>Comprar</span></label>
          <label><input type="radio" name="obj" value="alugar"><span>Alugar</span></label>
          <label><input type="radio" name="obj" value="investir"><span>Investir</span></label>
          <label><input type="radio" name="obj" value="vender meu imóvel"><span>Vender meu imóvel</span></label>
        </fieldset>
        <label class="consent"><input type="checkbox" name="ok" required><span>Autorizo a Cléia a entrar em contato comigo. Meus dados serão usados apenas para este atendimento.</span></label>
        <button class="btn" type="submit">Enviar meu contato</button>
      </form>
      <button type="button" class="link link--quiet exit-skip" data-x-close>Ou continuar navegando</button>
    </div>
  </div>
</dialog>'''


IG_SVG = '<svg viewBox="0 0 24 24" aria-hidden="true"><g fill="none" stroke="currentColor" stroke-width="1.8"><rect x="3" y="3" width="18" height="18" rx="5"/><circle cx="12" cy="12" r="4.2"/><circle cx="17.4" cy="6.6" r="1" fill="currentColor" stroke="none"/></g></svg>'
FB_SVG = '<svg viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d="M13.5 21v-7.5h2.6l.4-3h-3V8.6c0-.9.3-1.5 1.5-1.5h1.6V4.4c-.3 0-1.2-.1-2.3-.1-2.3 0-3.9 1.4-3.9 4v2.2H7.8v3h2.6V21z"/></svg>'
FACEBOOK = "https://www.facebook.com/Cleiaanicesio"   # empty hides the link


def fb_link():
    return (f'\n          <li><a href="{FACEBOOK}" target="_blank" rel="noopener">Facebook</a></li>'
            if FACEBOOK else "")


def foot(depth):
    p = "../" * depth
    h = p or "./"
    return f'''<footer class="foot">
  <div class="sc-wrap">
    <div class="foot-grid">
      <a class="foot-logo" href="https://www.instagram.com/elas_no_imovel/" target="_blank" rel="noopener"><img src="{p}{v('img/elas-tile.webp')}" alt="Logo do projeto Elas no Imóvel" width="480" height="480" loading="lazy"></a>
      <div class="foot-id">
        <p class="foot-name">Cléia Anicésio</p>
        <p class="foot-creci">CRECI MT 5597 | CRECI SC 63099</p>
        <hr>
        <p class="foot-role"><strong>Sócia e mentora do Projeto Elas no Imóvel</strong></p>
        <p class="foot-with">Ao lado de Carol Flores e Alessandra Lima</p>
        <a class="foot-btn" href="https://www.instagram.com/elas_no_imovel/" target="_blank" rel="noopener">{IG_SVG}<span>Conheça o Elas no Imóvel</span></a>
      </div>
      <nav class="foot-col" aria-label="Menu do rodapé">
        <p class="foot-h">Menu</p>
        <ul>
          <li><a href="{h}">Início</a></li>
          <li><a href="{p}#imoveis">Imóveis</a></li>
          <li><a href="{p}#sobre">Sobre</a></li>
          <li><a href="{p}#contato">Contato</a></li>
          <li><a href="{p}#vender">Vender meu imóvel</a></li>
        </ul>
      </nav>
      <div class="foot-col">
        <p class="foot-h">Redes sociais</p>
        <ul>
          <li><a href="https://www.instagram.com/cleia_anicesio/" target="_blank" rel="noopener">@cleia_anicesio</a></li>
          <li><a href="https://www.instagram.com/elas_no_imovel/" target="_blank" rel="noopener">@elas_no_imovel</a></li>{fb_link()}
          <li><a href="{wa('Olá, Cléia! Vim pelo seu site.')}" target="_blank" rel="noopener">WhatsApp (65) 99945-7413</a></li>
        </ul>
      </div>
    </div>
    <div class="foot-bar">
      <p>© 2026 Cléia Anicésio · Todos os direitos reservados</p>
      <p>CRECI MT 5597 | SC 63099</p>
    </div>
  </div>
</footer>
{SHARE_DIALOG}
{EXIT_DIALOG}
<script src="{p}{v('scrollcraft.js')}" defer></script>
<script src="{p}{v('site.js')}" defer></script>
</body></html>'''


def index():
    cards = "\n      ".join(card(i, "") for i in IMOVEIS)
    tipos = [t for t in ["Venda", "Locação", "Lançamento", "Investimento"] if any(i["tipo"] == t for i in IMOVEIS)]
    chips = '<button type="button" aria-pressed="true" data-f="">Todos</button>' + "".join(
        f'<button type="button" aria-pressed="false" data-f="{t}">{t}</button>' for t in tipos)
    return head("Cléia Anicésio · Imóveis de alto padrão em Cuiabá e no litoral de SC",
                "Casas, apartamentos, lotes e lançamentos em Cuiabá e no litoral de Santa Catarina, com a corretora Cléia Anicésio.",
                "og/cleia.jpg", BASE, 0) + f'''
<body>
{nav(0)}
<main id="top">

<section class="festa" id="ano-novo" aria-labelledby="festa-t">
  <div class="sc-wrap festa-grid">
    <img src="{v('img/ano_novo_2027.webp')}" width="1024" height="1536" alt="Cléia Anicésio sorrindo, de blusa amarela, com a mensagem: Feliz Ano Novo! Que 2027 seja um ano de saúde, paz, prosperidade e muitas conquistas para todos nós!">
    <div class="festa-copy">
      <h2 id="festa-t">Que 2027 seja um ano de novos começos, grandes conquistas, sonhos realizados e muitas bênçãos!</h2>
      <p>Aos meus clientes e amigos, minha gratidão pela confiança, pelo carinho e por cada oportunidade de fazer parte das suas histórias.</p>
      <p>Que nunca nos faltem fé para acreditar, coragem para recomeçar e motivos para celebrar!</p>
      <p>Que Deus abençoe cada família e que 2027 seja extraordinário para todos nós!</p>
    </div>
  </div>
</section>
<!-- New Year greeting: leaves on its own on Jan 11 2027 (Cuiabá time); then delete this block, .festa in site.css and the image -->
<script>if(Date.now()>=Date.parse("2027-01-11T00:00:00-04:00"))document.getElementById("ano-novo").remove()</script>

<section class="hero" data-sc-act="flow">
  <div class="sc-wrap hero-grid">
    <div class="hero-copy">
      <p class="eyebrow">Gestão comercial · Negócios imobiliários · Investimentos</p>
      <h1>Inteligência imobiliária para grandes decisões.</h1>
      <p class="lede">Mais de 15 anos de experiência conectando pessoas, imóveis e oportunidades.</p>
      <div class="hero-acts"><a class="btn btn--light btn--wide" href="#imoveis">Conheça as oportunidades</a><a class="link" href="{wa('Olá, Cléia! Vim pelo seu site.')}" target="_blank" rel="noopener">Falar com Cléia pelo WhatsApp {ARROW}</a></div>
    </div>
    <figure class="hero-photo">
      <div class="frame"><img src="{v('img/cleia_hero.webp')}" alt="Cléia Anicésio segurando um tablet num estande de lançamento" fetchpriority="high"></div>
    </figure>
  </div>
</section>

<section class="facts" aria-label="Em números">
  <div class="sc-wrap facts-row">
    <p><b><span data-sc-count="0 15">15</span>+</b><span>Anos de mercado</span></p>
    <p><b>R$ <span data-sc-count="0 300">300</span> mi+</b><span>VGV anual em operações</span></p>
    <p><b>MT e SC</b><span>Registros profissionais · CRECI 5597 e 63099</span></p>
  </div>
</section>

<section class="show" id="imoveis">
  <div class="show-stage">
    <div class="show-head sc-wrap">
      <div><h2>Imóveis disponíveis</h2><p class="show-sub">Venda, locação e lançamentos selecionados pela Cléia</p></div>
      <div class="chips" role="group" aria-label="Filtrar por tipo">{chips}</div>
    </div>
    <div class="rail-wrap">
    <button type="button" class="rail-btn rail-btn--prev" aria-label="Imóveis anteriores" data-rail="-1">{ARROW}</button>
    <button type="button" class="rail-btn" aria-label="Próximos imóveis" data-rail="1">{ARROW}</button>
    <div class="rail" id="rail" tabindex="0" aria-label="Imóveis, role para o lado">
      {cards}
      <aside class="rail-end">
        <p>Procura algo que não está aqui?</p>
        <p class="rail-end-sub">A Cléia trabalha com outros imóveis e lançamentos. Conte o que você precisa.</p>
        <a class="btn" href="{wa('Olá, Cléia! Procuro um imóvel e gostaria da sua ajuda.')}" target="_blank" rel="noopener">Falar no WhatsApp</a>
      </aside>
    </div>
    </div>
  </div>
</section>

<section class="contact" id="contato" style="--bg:url('{v('img/escada.webp')}')">
  <div class="sc-wrap contact-grid">
    <div class="contact-copy">
      <h2>O imóvel certo começa com uma boa escolha</h2>
      <p>Me conte um pouco sobre seus planos. Vou selecionar oportunidades que combinam com o que você procura.</p>
      <p class="contact-direct"><a href="{wa('Olá, Cléia! Vim pelo seu site.')}" target="_blank" rel="noopener">(65) 99945-7413</a></p>
    </div>
    <form id="f" class="form" novalidate>
      <p class="form-h">Como posso ajudar você?</p>
      <fieldset><legend>Selecione seu objetivo</legend>
        <label><input type="radio" name="obj" value="comprar" checked><span>Comprar</span></label>
        <label><input type="radio" name="obj" value="alugar"><span>Alugar</span></label>
        <label><input type="radio" name="obj" value="investir"><span>Investir</span></label>
      </fieldset>
      <label class="fld">Qual imóvel você procura?<select name="tipo" required><option value="" selected disabled>Selecione o tipo de imóvel</option><option>Casa em condomínio</option><option>Casa</option><option>Apartamento</option><option>Lote em condomínio</option><option>Área para incorporação</option><option>Sala comercial</option><option>Ainda não sei</option></select></label>
      <label class="fld">Qual faixa de investimento?<select name="faixa" required><option value="" selected disabled>Selecione uma faixa de valor</option><option>Até R$ 500 mil</option><option>R$ 500 mil a 1 milhão</option><option>R$ 1 a 2 milhões</option><option>Acima de R$ 2 milhões</option><option>Prefiro conversar</option></select></label>
      <label class="fld">Como posso chamar você?<input name="nome" autocomplete="name" required></label>
      <button class="btn" type="submit">{WA_SVG}<span>Enviar no WhatsApp</span></button>
    </form>
  </div>
</section>
<section class="sell" id="vender">
  <div class="sc-wrap sell-grid">
    <div class="sell-copy">
      <h2>Quero vender meu imóvel</h2>
      <p>Conte qual é o imóvel e onde fica. A Cléia avalia, indica o valor de mercado e cuida da divulgação para compradores qualificados.</p>
      <ul class="sell-steps">
        <li><b>Avaliação</b><span>Valor de mercado com base em imóveis parecidos na região.</span></li>
        <li><b>Divulgação</b><span>Seu imóvel apresentado a compradores qualificados.</span></li>
        <li><b>Negociação</b><span>Acompanhamento da proposta até a assinatura.</span></li>
      </ul>
    </div>
    <form id="fv" class="form" novalidate>
      <label class="fld">Tipo de imóvel<select name="tipo"><option>Casa</option><option>Casa em condomínio</option><option>Apartamento</option><option>Lote em condomínio</option><option>Área para incorporação</option><option>Sala comercial</option><option>Outro</option></select></label>
      <label class="fld">Bairro, condomínio ou cidade<input name="onde" autocomplete="off"></label>
      <label class="fld">Valor que você imagina (opcional)<input name="valor" inputmode="numeric" placeholder="Ex.: R$ 900 mil"></label>
      <label class="fld">Seu nome<input name="nome" autocomplete="name" required></label>
      <button class="btn" type="submit">{WA_SVG}<span>Enviar no WhatsApp</span></button>
    </form>
  </div>
</section>

<section class="about" id="sobre" data-sc-act="flow">
  <div class="sc-wrap about-grid">
    <figure class="about-photo">
      <img src="{v('img/cleia_sobre.webp')}" alt="Cléia Anicésio sentada em um escritório decorado" loading="lazy">
    </figure>
    <div class="about-copy">
      <h2>Sobre Cléia Anicésio</h2>
      <p>Com mais de 15 anos de experiência no mercado imobiliário, Cléia Anicésio construiu uma trajetória sólida em gestão comercial, liderança de equipes, grandes lançamentos e negócios de médio e alto padrão.</p>
      <p>Com passagens por grandes construtoras, como Plaenge, Vanguard e Dallo, acumula experiência em operações comerciais com VGV superior a R$ 300 milhões ao ano.</p>
      <p>Atua em Mato Grosso e Santa Catarina, conectando pessoas a oportunidades de compra, venda, locação e investimento imobiliário.</p>
      <p>É também mentora do <strong>Projeto Elas no Imóvel</strong>, ao lado das corretoras Carol Flores e Alessandra Lima, iniciativa voltada ao fortalecimento, desenvolvimento e protagonismo feminino no mercado imobiliário.</p>
      <blockquote class="about-quote"><p>Mais do que intermediar imóveis, conecto pessoas a oportunidades e transformo negócios em conquistas.</p><cite>Cléia Anicésio</cite></blockquote>
    </div>
  </div>
</section>

<section class="dream" aria-label="Realize o seu sonho">
  <img src="{v('img/sonho.webp')}" alt="Casal abraçado olhando a fachada de uma casa ao pôr do sol, com a frase Realize o seu sonho" width="1600" height="533" loading="lazy">
</section>
</main>
''' + foot(0)


def page(i):
    url = f"{BASE}imoveis/{i['slug']}/"
    p = "../../"
    fotos = i["fotos"]
    zap = interesse(i)
    # mosaic: video (if any) + photos, five tiles at most; the last one says how many photos are left
    tiles = ([f'<div class="tile tile--video"><video muted loop playsinline preload="metadata" poster="{p}{fotos[0]}" data-src="{p}{i["video"]}" aria-label="Vídeo: {e(i["titulo"])}"></video></div>']
             if i.get("video") else [])
    room = 5 - len(tiles)
    for n, f in enumerate(fotos[:room]):
        more = len(fotos) - room
        badge = f'<span class="more-badge">+{more} fotos</span>' if n == room - 1 and more > 0 else ""
        tiles.append(f'<button type="button" class="tile ph" data-i="{n}" aria-label="Ampliar foto {n + 1} de {len(fotos)}">'
                     f'<img src="{p}{f}" alt="{e(i["titulo"])}, foto {n + 1}" {"fetchpriority=high" if n == 0 else "loading=lazy"}>{badge}</button>')
    meas = " · ".join(f"<b>{e(x['valor'])}</b>" + (f" de área" if x["rotulo"] == "área" else f" {e(x['rotulo'])}" if x["rotulo"] else "") for x in i["medidas"])
    dest = "".join(f"<li>{e(d)}</li>" for d in i["destaques"])
    loc = f'<p class="loc"><b>Localização:</b> {e(i["localizacao"])}</p>' if (i.get("localizacao") or "").strip() else ""
    taxas = " · ".join(f"<b>{n}:</b> {e(i[k])}" for k, n in (("condominio", "Condomínio"), ("iptu", "IPTU")) if (i.get(k) or "").strip())
    loc += f'<p class="loc">{taxas}</p>' if taxas else ""
    antigo = f'<s>{e(i["preco_antigo"])}</s>' if i.get("preco_antigo") else ""
    sold = bool(i.get("vendido"))
    price = ('<span class="lab-sold">Vendido</span>' if sold else
             ('<span class="lab-sold">Reservado</span> ' if i.get("status") == "reservado" else "") + f'{antigo}{e(i["preco"])}')
    cta = "" if sold else f'<a class="btn btn--light" href="{zap}" target="_blank" rel="noopener">{WA_SVG}<span>Agendar visita</span></a>'
    side_cta = "" if sold else (f'<a class="btn" href="{zap}" target="_blank" rel="noopener">{WA_SVG}<span>Agendar visita</span></a>\n'
                                f'    <button type="button" class="btn btn--ghost" {share_attrs(i, p)}>Enviar a um cliente</button>')
    others = "\n      ".join(card(o, p) for o in IMOVEIS if o is not i)
    gallery = json.dumps([p + f for f in fotos])
    return head(f"{i['titulo']} · {'Vendido' if sold else i['preco']}", i["resumo"], og_name(i), url, 2) + f'''
<body class="page-prop" data-slug="{i["slug"]}">
{nav(2)}
<main>
<section class="prop-hero">
  <div class="sc-wrap">
    <a class="back" href="{p}#imoveis">Todos os imóveis</a>
    <div class="prop-head">
      <div>
        <p class="lab-kind">{e(i["tipo"])} · {e(i["local"])}</p>
        <h1>{e(i["titulo"])}</h1>{f'<p class="prop-ref">Código {e(i["codigo"])}</p>' if i.get("codigo") else ""}
      </div>
      <div class="prop-head-side">
        <p class="prop-price">{price}</p>
        {cta}
      </div>
    </div>
    <div class="mosaic mosaic--{len(tiles)}">{"".join(tiles)}</div>
  </div>
</section>
<section class="sc-wrap prop-body">
  <div class="prop-info">
    <p class="prop-sum">{e(i["resumo"])}</p>
    <p class="meas-line">{meas}</p>
    <h2>Informações sobre o imóvel</h2>
    <ul class="dest">{dest}</ul>{loc}
  </div>
  <aside class="prop-side">
    <div class="agent"><img src="{p}{v('img/cleia_hero.webp')}" alt="" loading="lazy"><p><b>Cléia Anicésio</b><small>CRECI MT 5597 · SC 63099</small></p></div>
    <p class="side-price">{price}</p>
    {side_cta}
    <p class="fine">Valores e disponibilidade sujeitos a alteração.</p>
  </aside>
</section>
<section class="more">
  <h2 class="sc-wrap">Outras sugestões, talvez você goste</h2>
  <div class="row">
      {others}
  </div>
</section>
</main>
<dialog class="lb" id="lb" data-fotos='{e(gallery)}' aria-label="Fotos do imóvel">
  <img alt="Foto ampliada">
  <p class="lb-count" aria-live="polite"></p>
  <button type="button" class="lb-x" aria-label="Fechar">×</button>
  <button type="button" class="lb-nav lb-prev" aria-label="Foto anterior" data-step="-1">{ARROW}</button>
  <button type="button" class="lb-nav" aria-label="Próxima foto" data-step="1">{ARROW}</button>
</dialog>
''' + foot(2)


if IMOVEIS:  # a sold listing's page drops price, WhatsApp and share
    _p = page({**IMOVEIS[0], "vendido": True, "preco": "R$ 123.456"})
    _q = page({**IMOVEIS[0], "codigo": "CA-777", "condominio": "R$ 900", "iptu": "R$ 2.400/ano", "status": "reservado", "vendido": False})
    assert "Código CA-777" in _q and "R$ 900" in _q and "R$ 2.400/ano" in _q and "Reservado" in _q and "CA-777" in _q.split("wa.me")[1]
    assert f'data-slug="{IMOVEIS[0]["slug"]}"' in _q and 'data-slug="t"' in card(_t, "")
    assert "Vendido" in _p and "R$ 123.456" not in _p and "Agendar visita" not in _p and "data-share" not in _p.split('<section class="more">')[0]


def make_og():
    """1200x630 JPG previews for WhatsApp. Needs Pillow; skipped (with a warning) if unavailable."""
    try:
        from PIL import Image, ImageOps
    except ImportError:
        print("aviso: Pillow ausente, prévias de WhatsApp não regeradas"); return
    os.makedirs(os.path.join(ROOT, "og"), exist_ok=True)
    jobs = [(i["fotos"][0], og_name(i), .5) for i in IMOVEIS] + [("img/cleia_hero.webp", "og/cleia.jpg", .25)]
    for src, out, cy in jobs:
        s, o = os.path.join(ROOT, src), os.path.join(ROOT, out)
        if os.path.exists(o) and os.path.getmtime(o) >= os.path.getmtime(s):
            continue
        im = ImageOps.fit(Image.open(s).convert("RGB"), (1200, 630), Image.LANCZOS, centering=(.5, cy))
        im.save(o, quality=84, optimize=True)


make_og()
open(os.path.join(ROOT, "index.html"), "w", encoding="utf-8").write(index())
keep = {i["slug"] for i in IMOVEIS}
if os.path.isdir(os.path.join(ROOT, "imoveis")):
    for d in os.listdir(os.path.join(ROOT, "imoveis")):  # drop pages of removed properties
        if d not in keep:
            shutil.rmtree(os.path.join(ROOT, "imoveis", d))
for i in IMOVEIS:
    d = os.path.join(ROOT, "imoveis", i["slug"])
    os.makedirs(d, exist_ok=True)
    open(os.path.join(d, "index.html"), "w", encoding="utf-8").write(page(i))
missing = [f for i in IMOVEIS for f in i["fotos"] + ([i["video"]] if i.get("video") else []) if not os.path.exists(os.path.join(ROOT, f))]
assert not missing, f"arquivos não encontrados: {missing}"
print("ok", len(IMOVEIS), "imóveis")
