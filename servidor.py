#!/usr/bin/env python3
"""
Servidor local + verificación matemática en Python para la app "Parábola en vivo".

Uso:
    python3 servidor.py                 # http://localhost:8000  (la cámara funciona en localhost)
    python3 servidor.py --https         # https://<IP-de-tu-PC>:8000  (necesario para usar la cámara del celular)
    python3 servidor.py --prueba        # autoprueba de la matemática (sin servidor)

Solo usa la biblioteca estándar de Python (no hay que instalar nada).
Endpoint:  POST /api/parabola   {"puntos": [[x1,y1],[x2,y2],[x3,y3]]}   (cm)
"""
import argparse
import functools
import json
import math
import os
import socket
import ssl
import subprocess
import sys
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer

AQUI = os.path.dirname(os.path.abspath(__file__))


# ----------------------------------------------------------------------
# Matemática de la parábola vertical  y = a x² + b x + c
# ----------------------------------------------------------------------
def parabola_tres_puntos(p1, p2, p3):
    """Coeficientes (a, b, c) de la parábola que pasa exactamente por 3 puntos."""
    (x1, y1), (x2, y2), (x3, y3) = p1, p2, p3
    d = (x1 - x2) * (x1 - x3) * (x2 - x3)
    if abs(d) < 1e-9:
        raise ValueError("Los tres puntos deben tener valores de x distintos.")
    a = (x3 * (y2 - y1) + x2 * (y1 - y3) + x1 * (y3 - y2)) / d
    b = (x3 * x3 * (y1 - y2) + x2 * x2 * (y3 - y1) + x1 * x1 * (y2 - y3)) / d
    c = (x2 * x3 * (x2 - x3) * y1 + x3 * x1 * (x3 - x1) * y2 + x1 * x2 * (x1 - x2) * y3) / d
    return a, b, c


def elementos(a, b, c):
    """Vértice, foco, directriz, lado recto y sus extremos."""
    if abs(a) < 1e-12:
        raise ValueError("a = 0: los puntos están alineados, no hay parábola.")
    h = -b / (2 * a)
    k = c - b * b / (4 * a)
    p = 1 / (4 * a)                      # distancia vértice-foco (con signo)
    return {
        "a": a, "b": b, "c": c,
        "h": h, "k": k, "p": p,
        "vertice": [h, k],
        "foco": [h, k + p],
        "directriz": k - p,
        "LR": abs(4 * p),
        "extremosLR": [[h - 2 * abs(p), k + p], [h + 2 * abs(p), k + p]],
        "abre": "arriba" if a > 0 else "abajo",
    }


# ----------------------------------------------------------------------
# Servidor
# ----------------------------------------------------------------------
class Manejador(SimpleHTTPRequestHandler):
    def end_headers(self):
        self.send_header("Cache-Control", "no-store")
        super().end_headers()

    def do_POST(self):
        if self.path != "/api/parabola":
            self.send_error(404)
            return
        try:
            largo = int(self.headers.get("Content-Length", "0"))
            datos = json.loads(self.rfile.read(largo) or b"{}")
            pts = datos["puntos"]
            if len(pts) != 3:
                raise ValueError("Se necesitan exactamente 3 puntos.")
            pts = [(float(x), float(y)) for x, y in pts]
            salida = elementos(*parabola_tres_puntos(*pts))
            codigo = 200
        except Exception as e:  # noqa: BLE001
            salida, codigo = {"error": str(e)}, 400
        cuerpo = json.dumps(salida).encode()
        self.send_response(codigo)
        self.send_header("Content-Type", "application/json")
        self.send_header("Content-Length", str(len(cuerpo)))
        self.end_headers()
        self.wfile.write(cuerpo)

    def log_message(self, fmt, *args):
        if "/api/" in (args[0] if args else ""):
            super().log_message(fmt, *args)


def ip_local():
    try:
        s = socket.socket(socket.AF_INET, socket.SOCK_DGRAM)
        s.connect(("10.255.255.255", 1))     # no envía datos; solo elige la interfaz
        ip = s.getsockname()[0]
        s.close()
        return ip
    except OSError:
        return "127.0.0.1"


def crear_certificado(ip):
    carpeta = os.path.join(AQUI, "certs")
    os.makedirs(carpeta, exist_ok=True)
    cert, llave = os.path.join(carpeta, "cert.pem"), os.path.join(carpeta, "key.pem")
    if not (os.path.exists(cert) and os.path.exists(llave)):
        base = ["openssl", "req", "-x509", "-newkey", "rsa:2048", "-nodes", "-days", "365",
                "-keyout", llave, "-out", cert, "-subj", "/CN=parabola"]
        san = ["-addext", f"subjectAltName=IP:{ip},IP:127.0.0.1,DNS:localhost"]
        try:
            subprocess.run(base + san, check=True, capture_output=True)
        except (subprocess.CalledProcessError, FileNotFoundError):
            try:
                subprocess.run(base, check=True, capture_output=True)
            except (subprocess.CalledProcessError, FileNotFoundError):
                sys.exit("No se pudo crear el certificado: instala OpenSSL o usa http://localhost.")
    return cert, llave


def autoprueba():
    # y = -0.02 (x - 50)² + 80  →  V(50, 80), p = -12.5, foco (50, 67.5), directriz y = 92.5, LR = 50
    a, b, c = parabola_tres_puntos((0, 30), (50, 80), (100, 30))
    e = elementos(a, b, c)
    esperado = {"h": 50, "k": 80, "p": -12.5, "LR": 50, "directriz": 92.5}
    for clave, valor in esperado.items():
        assert math.isclose(e[clave], valor, abs_tol=1e-9), (clave, e[clave], valor)
    assert all(math.isclose(u, v, abs_tol=1e-9) for u, v in zip(e["foco"], [50, 67.5]))
    assert all(math.isclose(u, v, abs_tol=1e-9) for u, v in zip(e["extremosLR"][0], [25, 67.5]))
    assert all(math.isclose(u, v, abs_tol=1e-9) for u, v in zip(e["extremosLR"][1], [75, 67.5]))
    print("Autoprueba OK:", json.dumps(e, indent=2))


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--puerto", type=int, default=8000)
    ap.add_argument("--https", action="store_true", help="HTTPS con certificado autofirmado (cámara del celular)")
    ap.add_argument("--prueba", action="store_true", help="ejecuta la autoprueba y sale")
    args = ap.parse_args()

    if args.prueba:
        autoprueba()
        return

    ip = ip_local()
    servidor = ThreadingHTTPServer(("0.0.0.0", args.puerto), functools.partial(Manejador, directory=AQUI))
    esquema = "http"
    if args.https:
        cert, llave = crear_certificado(ip)
        ctx = ssl.SSLContext(ssl.PROTOCOL_TLS_SERVER)
        ctx.load_cert_chain(cert, llave)
        servidor.socket = ctx.wrap_socket(servidor.socket, server_side=True)
        esquema = "https"

    print("\nParábola en vivo — servidor activo")
    print(f"  En esta computadora : {esquema}://localhost:{args.puerto}")
    if args.https:
        print(f"  En tu celular (misma red Wi-Fi): https://{ip}:{args.puerto}")
        print("  (el navegador avisará del certificado autofirmado: acepta continuar)")
    else:
        print("  Para usar la cámara del celular ejecuta:  python3 servidor.py --https")
    print("  Ctrl+C para salir\n")
    try:
        servidor.serve_forever()
    except KeyboardInterrupt:
        print("\nServidor detenido.")


if __name__ == "__main__":
    main()
