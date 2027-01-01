"""Gera os sprites 3D dos ônibus (Blender/Cycles).

Uso:  pip install bpy pillow && python tools/render-onibus.py
Saída: public/onibus/{sppo,brt}.webp      (72 rumos, de 5 em 5 graus, grade 9x8)
       public/onibus/{sppo,brt}-cor.webp  (máscara: onde entra a cor da pintura)

A pintura é renderizada em cinza neutro. O app aplica a cor só onde a máscara é branca
(ver src/map/busSprites.js), preservando teto, vidros, rodas e equipamentos.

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
        pintura=material("pintura", (0.76, 0.78, 0.80), 0.28, 0.12, verniz=0.6),   # lataria branca
        cor=material("cor", (0.50, 0.50, 0.50), 0.30, 0.05, verniz=0.5),           # recebe a cor no app
        teto=material("teto", (0.48, 0.51, 0.55), 0.50, 0.2),
        cinza=material("cinza", (0.16, 0.18, 0.21), 0.55, 0.3),
        vidro=material("vidro", (0.004, 0.022, 0.085), 0.08, 0.3, verniz=0.7),
        reflexo=material("reflexo", (0.07, 0.17, 0.33), 0.10, 0.4, verniz=0.7),
        preto=material("preto", (0.012, 0.013, 0.016), 0.45),
        pneu=material("pneu", (0.010, 0.010, 0.011), 0.8),
        aro=material("aro", (0.62, 0.64, 0.67), 0.22, 0.95),
        branco=material("branco", (0.92, 0.92, 0.92), 0.4),
        farol=material("farol", (0.9, 0.9, 0.85), 0.15, emissao=(1.0, 0.93, 0.78), forca=2.2),
        lanterna=material("lanterna", (0.5, 0.01, 0.01), 0.2, emissao=(1.0, 0.02, 0.01), forca=1.3),
        ambar=material("ambar", (0.8, 0.35, 0.02), 0.3, emissao=(1.0, 0.45, 0.03), forca=1.6),
        selo=material("selo", (0.006, 0.09, 0.45), 0.3),
        sanfona=material("sanfona", (0.07, 0.08, 0.095), 0.75),
    )


L_ = 2.8  # largura (levemente exagerada para leitura em tamanho pequeno)


def painel(pai, mat, lado, pontos, fora=0.022):
    """Recorte de pintura colado na lateral; pontos = [(y, z), ...]."""
    x0, x1 = lado * (L_ / 2 - 0.01), lado * (L_ / 2 + fora)
    n = len(pontos)
    v = [(x, y, z) for x in (x0, x1) for y, z in pontos]
    f = [tuple(range(n - 1, -1, -1)), tuple(range(n, 2 * n))]
    f += [(i, (i + 1) % n, n + (i + 1) % n, n + i) for i in range(n)]
    me = bpy.data.meshes.new("p")
    me.from_pydata(v, [], f)
    o = bpy.data.objects.new("p", me)
    bpy.context.collection.objects.link(o)
    o.parent = pai
    me.materials.append(mat)
    return o


def roda(pai, m, lado, y):
    W = L_
    cilindro(pai, m["preto"], (lado * (W / 2 - 0.02), y, 0.57), 0.72, 0.10)      # caixa de roda
    cilindro(pai, m["cinza"], (lado * (W / 2 + 0.0), y, 0.56), 0.66, 0.10)
    cilindro(pai, m["pneu"], (lado * (W / 2 - 0.05), y, 0.55), 0.57, 0.42, 0.10)
    cilindro(pai, m["aro"], (lado * (W / 2 + 0.165), y, 0.55), 0.34, 0.05)
    cilindro(pai, m["cinza"], (lado * (W / 2 + 0.19), y, 0.55), 0.24, 0.03)
    cilindro(pai, m["aro"], (lado * (W / 2 + 0.21), y, 0.55), 0.11, 0.07)
    for i in range(8):
        a = i * math.pi / 4
        cilindro(pai, m["aro"], (lado * (W / 2 + 0.205), y + 0.18 * math.cos(a), 0.55 + 0.18 * math.sin(a)), 0.035, 0.03, 0.01)


def modulo(pai, m, y0, y1, frente, traseira, portas, lado_porta, eixos):
    """Uma seção de carroceria entre y0 (traseira) e y1 (frente)."""
    c, comp, W = (y0 + y1) / 2, y1 - y0, L_
    caixa(pai, m["pintura"], (0, c, 1.05), (W, comp, 1.14), 0.24)               # saia
    caixa(pai, m["vidro"], (0, c, 2.12), (W - 0.04, comp - 0.06, 1.12), 0.12)   # faixa envidraçada
    caixa(pai, m["pintura"], (0, c, 2.84), (W, comp, 0.42), 0.20)               # cobertura
    caixa(pai, m["teto"], (0, c, 3.06), (W - 0.62, comp - 0.75, 0.07), 0.03)
    n = max(2, round(comp / 1.4))
    passo = comp / n
    for lado in (-1, 1):
        x = lado * (W / 2 - 0.005)
        for i in range(n):                                                       # reflexo em cada janela
            yj = y0 + passo * (i + 0.5)
            painel(pai, m["reflexo"], lado, [(yj - passo * 0.30, 1.72), (yj - passo * 0.08, 1.72),
                                             (yj + passo * 0.28, 2.50), (yj + passo * 0.06, 2.50)], 0.0)
        for i in range(1, n):
            caixa(pai, m["preto"], (x, y0 + passo * i, 2.12), (0.045, 0.11, 1.06))
        caixa(pai, m["cinza"], (x, c, 2.36), (0.04, comp - 0.4, 0.04))            # corrediça
        for z in (1.59, 2.65):                                                   # frisos das janelas
            caixa(pai, m["preto"], (x, c, z), (0.045, comp - 0.25, 0.055))
        for extremo in (y0 + 0.15, y1 - 0.15):                                   # colunas
            caixa(pai, m["pintura"], (lado * (W / 2 - 0.05), extremo, 2.12), (0.12, 0.28, 1.12), 0.05)
        # pintura: faixa baixa, filete e faixa do alto
        painel(pai, m["cor"], lado, [(y0 + 0.12, 0.66), (y1 - 0.12, 0.66), (y1 - 0.12, 1.12), (y0 + 0.12, 1.12)])
        painel(pai, m["cor"], lado, [(y0 + 0.12, 1.24), (y1 - 0.12, 1.24), (y1 - 0.12, 1.32), (y0 + 0.12, 1.32)])
        painel(pai, m["cor"], lado, [(y0 + 0.15, 2.76), (y1 - 0.15, 2.76), (y1 - 0.15, 2.96), (y0 + 0.15, 2.96)])
        caixa(pai, m["preto"], (lado * (W / 2 - 0.01), c, 0.54), (0.04, comp - 0.3, 0.16))
        k = max(3, round(comp / 1.25))
        for i in range(1, k):                                                    # tampas do bagageiro
            caixa(pai, m["cinza"], (lado * (W / 2 + 0.026), y0 + comp * i / k, 0.89), (0.012, 0.035, 0.44))
        for yl in (y0 + 0.5, c, y1 - 0.5):                                       # luzes laterais
            caixa(pai, m["ambar"], (lado * (W / 2 + 0.03), yl, 0.70), (0.02, 0.17, 0.07))
        # trilhos coloridos no teto, que é o que mais aparece no mapa
        caixa(pai, m["cor"], (lado * (W / 2 - 0.22), c, 3.065), (0.20, comp - 0.55, 0.06), 0.02)
    for yp in portas:
        x = lado_porta * (W / 2 + 0.028)
        caixa(pai, m["preto"], (x, yp, 1.66), (0.05, 1.26, 2.18), 0.02)
        for d in (-0.30, 0.30):
            caixa(pai, m["vidro"], (x + lado_porta * 0.022, yp + d, 1.72), (0.03, 0.50, 1.86), 0.01)
            caixa(pai, m["aro"], (x + lado_porta * 0.042, yp + d * 0.22, 1.55), (0.02, 0.04, 0.80))
        caixa(pai, m["ambar"], (x + lado_porta * 0.012, yp, 0.60), (0.03, 1.18, 0.05))   # degrau
        caixa(pai, m["selo"], (x + lado_porta * 0.02, yp - 0.82, 1.43), (0.02, 0.30, 0.30))  # acessibilidade
    for ye in eixos:
        for lado in (-1, 1):
            roda(pai, m, lado, ye)
    if frente:
        f = y1
        caixa(pai, m["vidro"], (0, f - 0.06, 1.98), (W - 0.26, 0.18, 1.52), 0.09)
        caixa(pai, m["preto"], (0, f + 0.035, 1.98), (0.06, 0.02, 1.46))
        for lado in (-1, 1):
            caixa(pai, m["cinza"], (lado * 0.55, f + 0.055, 1.48), (0.82, 0.02, 0.05))  # limpadores
            caixa(pai, m["cinza"], (lado * 0.22, f + 0.055, 1.74), (0.05, 0.02, 0.52))
        caixa(pai, m["preto"], (0, f - 0.03, 2.86), (2.0, 0.12, 0.36), 0.04)        # letreiro
        for i in range(9):
            caixa(pai, m["ambar"], (-0.72 + i * 0.18, f + 0.035, 2.86), (0.12, 0.02, 0.18 if i < 3 else 0.10))
        caixa(pai, m["cor"], (0, f - 0.02, 1.08), (W - 0.18, 0.08, 0.30), 0.03)      # máscara frontal
        caixa(pai, m["aro"], (0, f + 0.035, 1.09), (0.34, 0.02, 0.16), 0.02)         # emblema
        caixa(pai, m["preto"], (0, f - 0.04, 0.70), (W - 0.10, 0.18, 0.46), 0.07)    # para-choque
        caixa(pai, m["branco"], (0, f + 0.06, 0.70), (0.62, 0.02, 0.20))             # placa
        caixa(pai, m["selo"], (0, f + 0.072, 0.775), (0.62, 0.01, 0.05))
        for lado in (-1, 1):
            caixa(pai, m["farol"], (lado * 1.02, f + 0.05, 0.93), (0.40, 0.05, 0.18), 0.02)
            caixa(pai, m["ambar"], (lado * 1.28, f + 0.045, 0.93), (0.12, 0.05, 0.18), 0.02)
            caixa(pai, m["farol"], (lado * 0.92, f + 0.07, 0.62), (0.22, 0.03, 0.10), 0.01)
            caixa(pai, m["preto"], (lado * (W / 2 + 0.17), f - 0.05, 2.56), (0.42, 0.10, 0.09), 0.02)
            caixa(pai, m["cor"], (lado * (W / 2 + 0.38), f - 0.02, 2.16), (0.22, 0.24, 0.70), 0.08)
            caixa(pai, m["preto"], (lado * (W / 2 + 0.38), f - 0.15, 2.16), (0.16, 0.04, 0.58))
    if traseira:
        t = y0
        caixa(pai, m["vidro"], (0, t + 0.03, 2.2), (W - 0.5, 0.10, 0.90), 0.04)
        caixa(pai, m["cor"], (0, t + 0.02, 1.22), (W - 0.2, 0.08, 0.62), 0.03)
        for i in range(5):                                                       # grade do motor
            caixa(pai, m["preto"], (0, t - 0.03, 1.02 + i * 0.09), (1.25, 0.03, 0.04))
        caixa(pai, m["preto"], (0, t + 0.03, 0.70), (W - 0.10, 0.16, 0.42), 0.06)
        caixa(pai, m["branco"], (0, t - 0.06, 0.72), (0.62, 0.02, 0.20))
        caixa(pai, m["lanterna"], (0, t - 0.01, 2.90), (0.70, 0.04, 0.07))
        for lado in (-1, 1):
            for z, mat in ((1.46, "lanterna"), (1.22, "ambar"), (1.00, "branco")):
                caixa(pai, m[mat], (lado * 1.08, t - 0.04, z), (0.24, 0.05, 0.19), 0.02)


def ventilador(pai, m, x, y, z, r=0.34):
    for raio, mat, dz in ((r, "cinza", 0.0), (r * 0.82, "preto", 0.012), (r * 0.24, "aro", 0.03)):
        o = cilindro(pai, m[mat], (x, y, z + dz), raio, 0.04, 0.008)
        o.rotation_euler = (0, math.pi / 2, 0)
    for giro in (0, math.pi / 4, math.pi / 2, 3 * math.pi / 4):
        o = caixa(pai, m["cinza"], (x, y, z + 0.035), (r * 1.6, 0.035, 0.012))
        o.rotation_euler = (0, 0, giro)


def ar_condicionado(pai, m, y, comp):
    caixa(pai, m["pintura"], (0, y, 3.20), (1.74, comp, 0.30), 0.14)
    caixa(pai, m["cor"], (0, y + comp * 0.36, 3.355), (1.40, comp * 0.15, 0.04), 0.015)
    for dy in (-0.23, 0.10):
        ventilador(pai, m, 0, y + comp * dy, 3.37, min(0.44, comp * 0.15))
    for lado in (-1, 1):
        for i in range(8):
            caixa(pai, m["preto"], (lado * 0.70, y - comp * 0.38 + i * comp * 0.085, 3.355), (0.22, comp * 0.035, 0.015))


def escotilha(pai, m, y):
    caixa(pai, m["cinza"], (0, y, 3.115), (1.05, 0.95, 0.07), 0.04)
    caixa(pai, m["pintura"], (0, y, 3.16), (0.86, 0.76, 0.05), 0.04)
    caixa(pai, m["reflexo"], (0, y, 3.19), (0.56, 0.48, 0.02), 0.02)


def onibus_sppo(m):
    r = bpy.data.objects.new("sppo", None)
    bpy.context.collection.objects.link(r)
    modulo(r, m, -5.6, 5.6, True, True, [4.45, -0.55], 1, [3.05, -3.25])
    for lado in (-1, 1):                                                         # faixa diagonal
        painel(r, m["cor"], lado, [(-4.9, 1.12), (-3.9, 1.12), (-3.0, 1.58), (-4.0, 1.58)], 0.03)
        painel(r, m["cor"], lado, [(-5.35, 0.66), (-4.35, 0.66), (-3.9, 1.12), (-4.9, 1.12)], 0.03)
    ar_condicionado(r, m, 0.7, 3.5)
    escotilha(r, m, -2.15)
    caixa(r, m["cinza"], (0, -4.15, 3.17), (1.6, 1.7, 0.18), 0.08)                # compartimento traseiro
    for i in range(6):
        caixa(r, m["preto"], (0, -4.75 + i * 0.24, 3.265), (1.25, 0.09, 0.02))
    escotilha(r, m, 3.55)
    caixa(r, m["cor"], (0, 4.85, 3.08), (1.7, 0.42, 0.06), 0.02)
    caixa(r, m["preto"], (0.55, 2.75, 3.14), (0.28, 0.40, 0.08), 0.03)            # antena GPS
    return r


def onibus_brt(m):
    r = bpy.data.objects.new("brt", None)
    bpy.context.collection.objects.link(r)
    modulo(r, m, 0.55, 8.9, True, False, [6.0, 2.0], -1, [6.95, 1.75])
    modulo(r, m, -8.9, -0.55, False, True, [-3.3], -1, [-5.9])
    for i in range(6):                                                           # sanfona
        caixa(r, m["sanfona"], (0, -0.46 + i * 0.184, 1.80), (L_ - 0.02 - (i % 2) * 0.22, 0.13, 2.60 - (i % 2) * 0.16), 0.05)
    for lado in (-1, 1):
        for y0, y1 in ((0.75, 8.6), (-8.6, -0.75)):                              # saia colorida mais alta
            painel(r, m["cor"], lado, [(y0, 1.12), (y0 + 1.1, 1.12), (y0 + 1.9, 1.58), (y0 + 0.8, 1.58)], 0.03)
            painel(r, m["cor"], lado, [(y1 - 1.9, 0.66), (y1 - 1.1, 0.66), (y1 - 0.4, 1.58), (y1 - 1.2, 1.58)], 0.035)
    ar_condicionado(r, m, 4.5, 3.4)
    ar_condicionado(r, m, -4.7, 3.2)
    escotilha(r, m, 1.75)
    escotilha(r, m, -2.0)
    escotilha(r, m, 7.25)
    caixa(r, m["cinza"], (0, -7.6, 3.17), (1.6, 1.5, 0.18), 0.08)
    for i in range(5):
        caixa(r, m["preto"], (0, -8.1 + i * 0.25, 3.265), (1.25, 0.09, 0.02))
    caixa(r, m["cor"], (0, 8.2, 3.08), (1.7, 0.45, 0.06), 0.02)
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


def virar_mascara(onibus):
    """Troca tudo por emissão: branco na pintura, preto no resto."""
    s = bpy.context.scene
    for mat in bpy.data.materials:
        nos = mat.node_tree.nodes
        nos.clear()
        emissao, saida = nos.new("ShaderNodeEmission"), nos.new("ShaderNodeOutputMaterial")
        v = 1.0 if mat.name == "cor" else 0.0
        emissao.inputs["Color"].default_value = (v, v, v, 1)
        mat.node_tree.links.new(emissao.outputs["Emission"], saida.inputs["Surface"])
    for o in s.collection.all_objects:
        if o.type == "MESH" and o.is_shadow_catcher:
            o.hide_render = True
    s.cycles.samples = 8
    s.cycles.use_denoising = False


def gerar(nome, construir, resolucao, escala, quadros=None):
    bpy.ops.wm.read_factory_settings(use_empty=True)
    cena(resolucao, escala)
    onibus = construir(materiais())
    os.makedirs(SAIDA, exist_ok=True)
    folha = Image.new("RGBA", (resolucao * COLUNAS, resolucao * (QUADROS // COLUNAS)))
    mascara = Image.new("L", folha.size)
    lista = list(quadros if quadros is not None else range(QUADROS))
    with tempfile.TemporaryDirectory() as tmp:
        def render(i):
            rumo = math.radians(i * 360 / QUADROS)
            theta = math.atan2(math.sin(rumo) * math.sin(ELEVACAO), math.cos(rumo))
            onibus.rotation_euler = (0, 0, -theta)
            bpy.context.scene.render.filepath = os.path.join(tmp, f"{i}.png")
            bpy.ops.render.render(write_still=True)
            return Image.open(os.path.join(tmp, f"{i}.png")).convert("RGBA")

        def posicao(i):
            return (i % COLUNAS) * resolucao, (i // COLUNAS) * resolucao

        for i in lista:
            q = render(i)
            q.putalpha(q.getchannel("A").point(lambda a: max(0, round((a - 22) * 255 / 233))))
            folha.paste(sombra_suave(q), posicao(i))
        virar_mascara(onibus)
        for i in lista:
            q = render(i)
            preto = Image.new("RGBA", q.size, (0, 0, 0, 255))
            mascara.paste(Image.alpha_composite(preto, q).getchannel("R"), posicao(i))
    destino = os.path.join(SAIDA, f"{nome}.webp")
    folha.save(destino, "WEBP", quality=90, method=6)
    mascara.save(os.path.join(SAIDA, f"{nome}-cor.webp"), "WEBP", quality=88, method=6)
    print("OK", destino, os.path.getsize(destino), file=sys.stderr)


# tamanho do quadro (px) e largura do mundo coberta por ele (m).
# Os mesmos números estão em src/map/busSprites.js.
MODELOS = {"sppo": (onibus_sppo, 224, 13.4), "brt": (onibus_brt, 320, 20.4)}

if __name__ == "__main__":
    amostra = [int(a) for a in sys.argv[1:]] or None
    for nome, (fn, res, esc) in MODELOS.items():
        gerar(nome, fn, res, esc, amostra)
