"""Gera os sprites 3D dos ônibus (Blender/Cycles).

Uso:  pip install bpy pillow && python tools/render-onibus.py
Saída: public/onibus/{sppo,brt}.webp  (72 rumos, de 5 em 5 graus, grade 9x8)

A frente do modelo aponta para +Y (norte). A câmera olha do sul, inclinada,
e cada quadro é girado para que o eixo do ônibus NA TELA coincida exatamente
com o rumo geográfico (compensa o achatamento da perspectiva).
"""
import math, os, sys, tempfile
import bpy
from mathutils import Vector
from PIL import Image

ELEVACAO = math.radians(49)   # 90 = visto de cima
QUADROS, COLUNAS = 72, 9
SAIDA = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "public", "onibus")


def material(nome, cor, rugosidade=0.4, metal=0.0, emissao=None, forca=0.0, verniz=0.0):
    m = bpy.data.materials.new(nome)
    m.use_nodes = True
    b = m.node_tree.nodes["Principled BSDF"]
    b.inputs["Base Color"].default_value = (*cor, 1)
    b.inputs["Roughness"].default_value = rugosidade
    b.inputs["Metallic"].default_value = metal
    b.inputs["Coat Weight"].default_value = verniz
    if emissao:
        b.inputs["Emission Color"].default_value = (*emissao, 1)
        b.inputs["Emission Strength"].default_value = forca
    return m


def caixa(pai, mat, centro, tam, raio=0.0, seg=3):
    x, y, z = (t / 2 for t in tam)
    v = [(-x, -y, -z), (x, -y, -z), (x, y, -z), (-x, y, -z),
         (-x, -y, z), (x, -y, z), (x, y, z), (-x, y, z)]
    f = [(0, 3, 2, 1), (4, 5, 6, 7), (0, 1, 5, 4), (1, 2, 6, 5), (2, 3, 7, 6), (3, 0, 4, 7)]
    me = bpy.data.meshes.new("c")
    me.from_pydata(v, [], f)
    o = bpy.data.objects.new("c", me)
    bpy.context.collection.objects.link(o)
    o.location, o.parent = centro, pai
    me.materials.append(mat)
    if raio:
        md = o.modifiers.new("b", "BEVEL")
        md.width, md.segments = min(raio, min(tam) * 0.49), seg
        for p in me.polygons:
            p.use_smooth = True
    return o


def cilindro(pai, mat, centro, raio, largura, bisel=0.05):
    n = 32
    v = [(s * largura / 2, raio * math.cos(a), raio * math.sin(a))
         for s in (-1, 1) for a in (2 * math.pi * i / n for i in range(n))]
    f = [(i, (i + 1) % n, n + (i + 1) % n, n + i) for i in range(n)]
    f += [tuple(range(n - 1, -1, -1)), tuple(range(n, 2 * n))]
    me = bpy.data.meshes.new("r")
    me.from_pydata(v, [], f)
    o = bpy.data.objects.new("r", me)
    bpy.context.collection.objects.link(o)
    o.location, o.parent = centro, pai
    me.materials.append(mat)
    md = o.modifiers.new("b", "BEVEL")
    md.width, md.segments, md.limit_method = bisel, 2, "ANGLE"
    return o


def materiais():
    return dict(
        pintura=material("pintura", (0.80, 0.82, 0.85), 0.28, 0.15, verniz=0.6),
        teto=material("teto", (0.62, 0.65, 0.69), 0.45, 0.2),
        vidro=material("vidro", (0.004, 0.030, 0.125), 0.10, 0.25, verniz=0.5),
        preto=material("preto", (0.012, 0.013, 0.016), 0.45),
        pneu=material("pneu", (0.010, 0.010, 0.011), 0.8),
        aro=material("aro", (0.55, 0.57, 0.60), 0.25, 0.9),
        farol=material("farol", (0.9, 0.9, 0.85), 0.15, emissao=(1.0, 0.93, 0.78), forca=2.2),
        lanterna=material("lanterna", (0.5, 0.01, 0.01), 0.2, emissao=(1.0, 0.02, 0.01), forca=1.3),
        ambar=material("ambar", (0.8, 0.35, 0.02), 0.3, emissao=(1.0, 0.45, 0.03), forca=1.6),
        azul=material("azul", (0.006, 0.075, 0.30), 0.3, 0.2, verniz=0.6),
        sanfona=material("sanfona", (0.10, 0.11, 0.13), 0.7),
        laranja=material("laranja", (0.95, 0.19, 0.004), 0.28, 0.1, verniz=0.7),
    )


L_ = 2.8  # largura (levemente exagerada para leitura em tamanho pequeno)


def modulo(pai, m, y0, y1, frente, traseira, portas, lado_porta, faixa, eixos):
    """Uma seção de carroceria entre y0 (traseira) e y1 (frente)."""
    c, comp, W = (y0 + y1) / 2, y1 - y0, L_
    caixa(pai, m["pintura"], (0, c, 1.05), (W, comp, 1.14), 0.24)               # saia
    caixa(pai, m["vidro"], (0, c, 2.12), (W - 0.04, comp - 0.06, 1.12), 0.12)   # faixa envidraçada
    caixa(pai, m["pintura"], (0, c, 2.84), (W, comp, 0.42), 0.20)               # cobertura
    caixa(pai, m["teto"], (0, c, 3.06), (W - 0.55, comp - 0.7, 0.07), 0.03)
    n = max(2, round(comp / 1.55))
    for lado in (-1, 1):
        for i in range(1, n):
            caixa(pai, m["preto"], (lado * (W / 2 - 0.005), y0 + comp * i / n, 2.12), (0.035, 0.09, 1.06))
        for extremo in (y0 + 0.14, y1 - 0.14):                                   # colunas
            caixa(pai, m["pintura"], (lado * (W / 2 - 0.05), extremo, 2.12), (0.12, 0.26, 1.12), 0.05)
        caixa(pai, faixa, (lado * (W / 2 + 0.004), c, 1.42), (0.03, comp - 0.35, 0.20))
        caixa(pai, m["preto"], (lado * (W / 2 - 0.01), c, 0.55), (0.04, comp - 0.3, 0.16))
    for yp in portas:
        x = lado_porta * (W / 2 + 0.012)
        caixa(pai, m["preto"], (x, yp, 1.66), (0.05, 1.22, 2.16), 0.02)
        for d in (-0.30, 0.30):
            caixa(pai, m["vidro"], (x + lado_porta * 0.022, yp + d, 1.72), (0.03, 0.50, 1.86), 0.01)
    for ye in eixos:
        for lado in (-1, 1):
            cilindro(pai, m["preto"], (lado * (W / 2 - 0.02), ye, 0.56), 0.68, 0.10)
            cilindro(pai, m["pneu"], (lado * (W / 2 - 0.08), ye, 0.55), 0.55, 0.40, 0.09)
            cilindro(pai, m["aro"], (lado * (W / 2 + 0.135), ye, 0.55), 0.30, 0.04)
            cilindro(pai, m["preto"], (lado * (W / 2 + 0.165), ye, 0.55), 0.11, 0.04)
    if frente:
        f = y1
        caixa(pai, m["vidro"], (0, f - 0.06, 1.98), (W - 0.26, 0.18, 1.52), 0.09)
        caixa(pai, m["preto"], (0, f + 0.035, 1.98), (0.05, 0.02, 1.46))
        caixa(pai, m["preto"], (0, f - 0.03, 2.86), (1.85, 0.12, 0.30), 0.04)     # letreiro
        caixa(pai, m["ambar"], (0, f + 0.035, 2.86), (1.45, 0.02, 0.13))
        caixa(pai, m["preto"], (0, f - 0.04, 0.72), (W - 0.12, 0.16, 0.44), 0.07)  # para-choque
        for lado in (-1, 1):
            caixa(pai, m["farol"], (lado * 0.95, f + 0.04, 0.93), (0.48, 0.05, 0.18), 0.02)
            caixa(pai, m["preto"], (lado * (W / 2 + 0.17), f - 0.05, 2.52), (0.42, 0.09, 0.08), 0.02)
            caixa(pai, m["preto"], (lado * (W / 2 + 0.36), f - 0.02, 2.14), (0.18, 0.20, 0.66), 0.07)
    if traseira:
        t = y0
        caixa(pai, m["vidro"], (0, t + 0.03, 2.2), (W - 0.5, 0.10, 0.90), 0.04)
        caixa(pai, m["preto"], (0, t + 0.03, 0.72), (W - 0.12, 0.14, 0.42), 0.06)
        caixa(pai, m["teto"], (0, t - 0.005, 1.22), (1.3, 0.03, 0.42), 0.02)
        for lado in (-1, 1):
            caixa(pai, m["lanterna"], (lado * 1.07, t - 0.02, 1.25), (0.22, 0.05, 0.50), 0.02)


def ar_condicionado(pai, m, y, comp):
    caixa(pai, m["pintura"], (0, y, 3.20), (1.72, comp, 0.30), 0.14)
    for i in range(5):
        caixa(pai, m["preto"], (0, y - comp * 0.28 + i * comp * 0.14, 3.355), (1.05, comp * 0.055, 0.02))


def onibus_sppo(m):
    r = bpy.data.objects.new("sppo", None)
    bpy.context.collection.objects.link(r)
    modulo(r, m, -5.6, 5.6, True, True, [4.45, -0.55], 1, m["azul"], [3.05, -3.25])
    ar_condicionado(r, m, 0.9, 3.4)
    caixa(r, m["teto"], (0, -2.9, 3.13), (1.5, 1.5, 0.14), 0.06)
    caixa(r, m["preto"], (0, 3.9, 3.12), (0.8, 0.8, 0.05), 0.02)
    return r


def onibus_brt(m):
    r = bpy.data.objects.new("brt", None)
    bpy.context.collection.objects.link(r)
    modulo(r, m, 0.55, 8.9, True, False, [6.0, 2.0], -1, m["laranja"], [6.95, 1.75])
    modulo(r, m, -8.9, -0.55, False, True, [-3.3], -1, m["laranja"], [-5.9])
    for i in range(6):                                                           # sanfona
        caixa(r, m["sanfona"], (0, -0.46 + i * 0.184, 1.80), (L_ - 0.02 - (i % 2) * 0.18, 0.13, 2.60 - (i % 2) * 0.14), 0.05)
    for y0, y1 in ((0.55, 8.9), (-8.9, -0.55)):
        c, comp = (y0 + y1) / 2, y1 - y0
        for lado in (-1, 1):
            caixa(r, m["laranja"], (lado * (L_ / 2 - 0.13), c, 3.03), (0.24, comp - 0.3, 0.09), 0.03)
            caixa(r, m["laranja"], (lado * (L_ / 2 + 0.006), c, 0.86), (0.03, comp - 2.6, 0.30))
    caixa(r, m["laranja"], (0, 8.87, 1.28), (L_ - 0.3, 0.10, 0.22), 0.03)
    ar_condicionado(r, m, 4.4, 3.2)
    ar_condicionado(r, m, -4.6, 3.0)
    return r


def apontar(obj, direcao):
    obj.rotation_euler = Vector(direcao).to_track_quat("-Z", "Y").to_euler()


def cena(resolucao, escala):
    s = bpy.context.scene
    s.render.engine = "CYCLES"
    s.cycles.samples = 24
    s.cycles.use_denoising = True
    s.render.film_transparent = True
    s.render.resolution_x = s.render.resolution_y = resolucao
    s.render.image_settings.file_format = "PNG"
    s.render.image_settings.color_mode = "RGBA"
    s.view_settings.view_transform = "Standard"
    w = bpy.data.worlds.new("w")
    s.world = w
    w.use_nodes = True
    fundo = w.node_tree.nodes["Background"]
    fundo.inputs["Color"].default_value = (0.55, 0.65, 0.85, 1)
    fundo.inputs["Strength"].default_value = 0.55

    cam = bpy.data.cameras.new("cam")
    cam.type, cam.ortho_scale = "ORTHO", escala
    co = bpy.data.objects.new("cam", cam)
    s.collection.objects.link(co)
    alvo = Vector((0, 0, 1.55))
    d = Vector((0, math.cos(ELEVACAO), -math.sin(ELEVACAO)))
    co.location = alvo - d * 60
    apontar(co, d)
    s.camera = co

    for nome, direcao, forca, cor, angulo in (
            ("sol", (0.34, -0.20, -0.92), 2.4, (1.0, 0.95, 0.88), 35),
            ("preenchimento", (-0.7, 0.5, -0.5), 0.7, (0.65, 0.76, 1.0), 60)):
        l = bpy.data.lights.new(nome, "SUN")
        l.energy, l.color, l.angle = forca, cor, math.radians(angulo)
        lo = bpy.data.objects.new(nome, l)
        s.collection.objects.link(lo)
        apontar(lo, direcao)

    chao = caixa(None, material("chao", (0.5, 0.5, 0.5)), (0, 0, -0.06), (80, 80, 0.1))
    chao.is_shadow_catcher = True


def sombra_suave(q):
    """Clareia a sombra (pixels quase pretos e semitransparentes) para o mapa claro."""
    q.putdata([(r, g, b, round(a * 0.68) if max(r, g, b) < 14 and a < 235 else a) for r, g, b, a in q.getdata()])
    return q


def gerar(nome, construir, resolucao, escala, quadros=None):
    bpy.ops.wm.read_factory_settings(use_empty=True)
    cena(resolucao, escala)
    onibus = construir(materiais())
    os.makedirs(SAIDA, exist_ok=True)
    folha = Image.new("RGBA", (resolucao * COLUNAS, resolucao * (QUADROS // COLUNAS)))
    with tempfile.TemporaryDirectory() as tmp:
        for i in (quadros if quadros is not None else range(QUADROS)):
            rumo = math.radians(i * 360 / QUADROS)
            theta = math.atan2(math.sin(rumo) * math.sin(ELEVACAO), math.cos(rumo))
            onibus.rotation_euler = (0, 0, -theta)
            bpy.context.scene.render.filepath = os.path.join(tmp, f"{i}.png")
            bpy.ops.render.render(write_still=True)
            q = Image.open(os.path.join(tmp, f"{i}.png")).convert("RGBA")
            q.putalpha(q.getchannel("A").point(lambda a: max(0, round((a - 22) * 255 / 233))))
            q = sombra_suave(q)
            folha.paste(q, ((i % COLUNAS) * resolucao, (i // COLUNAS) * resolucao))
    destino = os.path.join(SAIDA, f"{nome}.webp")
    folha.save(destino, "WEBP", quality=90, method=6)
    print("OK", destino, os.path.getsize(destino), file=sys.stderr)


# tamanho do quadro (px) e largura do mundo coberta por ele (m).
# Os mesmos números estão em src/map/busSprites.js.
MODELOS = {"sppo": (onibus_sppo, 192, 13.4), "brt": (onibus_brt, 272, 20.4)}

if __name__ == "__main__":
    amostra = [int(a) for a in sys.argv[1:]] or None
    for nome, (fn, res, esc) in MODELOS.items():
        gerar(nome, fn, res, esc, amostra)
