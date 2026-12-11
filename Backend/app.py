
from flask import Flask, request, jsonify, session, send_from_directory, redirect
from datetime import datetime, timedelta
from pathlib import Path
import os
import sys
import hashlib
import oracledb
import socket
import threading
import webview
from database import get_connection

app = Flask(__name__)

#Rutas de la carpeta
if getattr(sys, "frozen", False):
    BASE_DIR = Path(sys._MEIPASS)
else:
    BASE_DIR = Path(__file__).resolve().parent.parent

FRONTEND_DIR = BASE_DIR / "Frontend"
HTML_DIR = FRONTEND_DIR / "html"
CSS_DIR = HTML_DIR / "css"
JS_DIR = FRONTEND_DIR / "js"
IMG_DIR = FRONTEND_DIR / "img"
HTML_IMG_DIR = HTML_DIR / "img"

#Configuracion de las sesiones
app.secret_key = os.environ.get(
    "SECRET_KEY",
    "cambia-esta-clave-antes-de-publicar"
)

app.config["SESSION_COOKIE_HTTPONLY"] = True
app.config["SESSION_COOKIE_SAMESITE"] = "Lax"
intentos = {}

MAX_INTENTOS = 3
TIEMPO_BLOQUEO = 30

def hash_sha256(texto: str) -> str:
    return hashlib.sha256(texto.encode("utf-8")).hexdigest().lower()

def probar_conexion_oracle():
    """Verifica conexión con la base de datos y retorna datos de la sesión."""
    conn = get_connection()
    cursor = conn.cursor()
    try:
        cursor.execute(
            """
            SELECT
                USER,
                SYS_CONTEXT('USERENV', 'CON_NAME'),
                SYS_CONTEXT('USERENV', 'INSTANCE_NAME')
            FROM DUAL
            """
        )
        usuario, contenedor, instancia = cursor.fetchone()
        return {
            "conectado": True,
            "usuario": usuario,
            "contenedor": contenedor,
            "instancia": instancia,
            "version": conn.version
        }
    finally:
        cursor.close()
        conn.close()


#Rutas del Frontend
@app.route("/")
def inicio():
    return redirect("/html/login.html")

@app.route("/html/<path:filename>")
def paginas_html(filename):
    return send_from_directory(str(HTML_DIR), filename)

@app.route("/css/<path:filename>")
def archivos_css(filename):
    return send_from_directory(str(CSS_DIR), filename)

@app.route("/js/<path:filename>")
def archivos_js(filename):
    return send_from_directory(str(JS_DIR), filename)

@app.route("/img/<path:filename>")
def imagenes(filename):
    archivo = IMG_DIR / filename

    if archivo.is_file():
        return send_from_directory(str(IMG_DIR), filename)

    return send_from_directory(str(HTML_IMG_DIR), filename)

#Estado de conexion a la base de datos
@app.route("/api/estado-bd", methods=["GET"])
def estado_bd():
    try:
        return jsonify(probar_conexion_oracle())
    except oracledb.Error as error:
        return jsonify({
            "conectado": False,
            "error": str(error)
        }), 500

#Inicio de Sesion
@app.route("/api/login", methods=["POST"])
def login():
    datos = request.get_json(silent=True) or {}

    usuario = datos.get("username", "").strip()
    contrasena = datos.get("password", "")

    if not usuario or not contrasena:
        return jsonify({
            "success": False,
            "message": "Por favor, complete todos los campos."
        }), 400

    clave = (request.remote_addr, usuario.lower())
    ahora = datetime.now()
    registro = intentos.get(clave)

    #Verificar si el usuario está bloqueado temporalmente
    if registro and registro.get("bloqueado_hasta"):
        restante = (registro["bloqueado_hasta"] - ahora).total_seconds()
        if restante > 0:
            segundos = int(restante) + 1
            return jsonify({
                "success": False,
                "message": f"Inicio de sesión bloqueado. Intente nuevamente en {segundos} segundos.",
                "blocked": True,
                "remaining": segundos
            }), 429

        intentos.pop(clave, None)

    #Consultar credenciales
    try:
        conn = get_connection()
    except oracledb.Error as error:
        print("[ERROR ORACLE AL CONECTAR]:", error)
        return jsonify({
            "success": False,
            "message": "No hay conexión con la base de datos."
        }), 500

    cursor = conn.cursor()
    try:
        cursor.execute(
            """
            SELECT id_usuario, nombre, username, contrasena, rol, estado
            FROM usuarios
            WHERE LOWER(username) = LOWER(:1)
            """,
            [usuario],
        )
        fila = cursor.fetchone()

        if fila:
            id_usuario, nombre, db_user, db_pass, db_rol, estado = fila

            if estado != "ACTIVO":
                return jsonify({
                    "success": False,
                    "message": "Esta cuenta se encuentra INACTIVA."
                }), 403

            if db_pass.lower() == hash_sha256(contrasena):
                rol_front = "cajero" if db_rol == "CAJERO" else "admin"

                cursor.execute(
                    "UPDATE usuarios SET ultimo_acceso = CURRENT_TIMESTAMP WHERE id_usuario = :1",
                    [id_usuario],
                )
                cursor.execute(
                    """
                    INSERT INTO auditoria (id_usuario, accion, tabla_afectada, id_registro, descripcion)
                    VALUES (:1, 'INICIO_SESION', 'USUARIOS', :2, :3)
                    """,
                    [id_usuario, id_usuario, f"Inicio de sesión de {db_user}"],
                )
                conn.commit()

                intentos.pop(clave, None)
                session.clear()
                session["id_usuario"] = id_usuario
                session["usuario"] = nombre
                session["rol"] = rol_front

                destino = (
                    "/html/cajero/dashboard.html"
                    if rol_front == "cajero"
                    else "/html/administrador/dashboard.html"
                )

                return jsonify({
                    "success": True,
                    "message": "Inicio de sesión exitoso.",
                    "username": nombre,
                    "role": rol_front,
                    "redirect": destino
                })

    except oracledb.Error as error:
        print("[ERROR SQL EN LOGIN]:", error)
        return jsonify({
            "success": False,
            "message": "Error interno consultando la base de datos."
        }), 500
    finally:
        cursor.close()
        conn.close()

    #Usuario o contraseña sino coinciden
    if clave not in intentos:
        intentos[clave] = {"fallidos": 0}

    intentos[clave]["fallidos"] += 1
    fallidos = intentos[clave]["fallidos"]

    if fallidos >= MAX_INTENTOS:
        intentos[clave]["bloqueado_hasta"] = ahora + timedelta(seconds=TIEMPO_BLOQUEO)
        return jsonify({
            "success": False,
            "message": "Acceso bloqueado durante 30 segundos.",
            "blocked": True,
            "remaining": TIEMPO_BLOQUEO
        }), 429

    restantes = MAX_INTENTOS - fallidos
    return jsonify({
        "success": False,
        "message": f"Credenciales incorrectas. Le quedan {restantes} intentos.",
        "remaining_attempts": restantes
    }), 401

def mensaje_oracle(error: Exception) -> str:
    """Extrae el mensaje limpio de RAISE_APPLICATION_ERROR (-20001..)."""
    texto = str(error)
    for linea in texto.splitlines():
        if "ORA-20" in linea:
            partes = linea.split(": ", 1)
            return partes[1] if len(partes) > 1 else linea
    return texto

#Productos y Inventario
@app.route("/api/productos", methods=["GET"])
def listar_productos():
    if "usuario" not in session:
        return jsonify({"success": False, "message": "No autenticado."}), 401

    conn = get_connection()
    cursor = conn.cursor()
    try:
        cursor.execute(
            """
            SELECT id_producto, codigo_producto, nombre, categoria, plataforma, marca,
                   precio_venta, precio_compra, stock, stock_minimo
            FROM productos
            WHERE estado = 'ACTIVO'
            ORDER BY id_producto DESC
            """
        )
        productos = [
            {
                "id": f[0],
                "sku": f[1],
                "name": f[2],
                "category": f[3],
                "platform": f[4],
                "brand": f[5],
                "price": float(f[6]),
                "cost": float(f[7]),
                "stock": int(f[8]),
                "minimum": int(f[9]),
            }
            for f in cursor.fetchall()
        ]
        return jsonify({"success": True, "productos": productos})
    finally:
        cursor.close()
        conn.close()


@app.route("/api/productos", methods=["POST"])
def crear_producto():
    if session.get("rol") != "admin":
        return jsonify({"success": False, "message": "Solo administradores."}), 403

    datos = request.get_json(silent=True) or {}
    conn = get_connection()
    cursor = conn.cursor()
    try:
        cursor.callproc(
            "PKG_SGV_GAMING.SP_CREAR_PRODUCTO",
            [
                datos.get("sku", ""),
                datos.get("name", ""),
                datos.get("description") or None,
                datos.get("category", "Consolas"),
                datos.get("platform", ""),
                datos.get("brand", "Genérica"),
                int(datos.get("stock", 0)),
                float(datos.get("cost", 0)),
                float(datos.get("price", 0)),
                int(datos.get("minimum", 0)),
                session.get("id_usuario"),
            ],
        )
        conn.commit()
        return jsonify({"success": True, "message": "Producto registrado."}), 201
    except oracledb.Error as e:
        conn.rollback()
        return jsonify({"success": False, "message": mensaje_oracle(e)}), 400
    finally:
        cursor.close()
        conn.close()


@app.route("/api/productos/<int:id_producto>/stock", methods=["PATCH"])
def sumar_stock(id_producto):
    if session.get("rol") != "admin":
        return jsonify({"success": False, "message": "Solo administradores."}), 403

    datos = request.get_json(silent=True) or {}
    conn = get_connection()
    cursor = conn.cursor()
    try:
        cursor.callproc(
            "PKG_SGV_GAMING.SP_SUMAR_STOCK",
            [id_producto, int(datos.get("quantity", 0)), session.get("id_usuario")],
        )
        conn.commit()
        return jsonify({"success": True, "message": "Inventario registrado."})
    except oracledb.Error as e:
        conn.rollback()
        return jsonify({"success": False, "message": mensaje_oracle(e)}), 400
    finally:
        cursor.close()
        conn.close()


@app.route("/api/productos/<int:id_producto>", methods=["DELETE"])
def eliminar_producto(id_producto):
    if session.get("rol") != "admin":
        return jsonify({"success": False, "message": "Solo administradores."}), 403

    conn = get_connection()
    cursor = conn.cursor()
    try:
        cursor.execute("UPDATE productos SET estado = 'INACTIVO' WHERE id_producto = :1", [id_producto])
        conn.commit()
        return jsonify({"success": True, "message": "Producto retirado del catálogo."})
    finally:
        cursor.close()
        conn.close()

#Clientes
@app.route("/api/clientes", methods=["GET"])
def listar_clientes():
    if "usuario" not in session:
        return jsonify({"success": False, "message": "No autenticado."}), 401

    conn = get_connection()
    cursor = conn.cursor()
    try:
        cursor.execute(
            """
            SELECT id_cliente, documento, nombre, NVL(telefono, ''), NVL(email, ''), NVL(direccion, '')
            FROM clientes
            WHERE documento <> '0000000000'
            ORDER BY id_cliente DESC
            """
        )
        clientes = [
            {
                "id": f[0],
                "document": f[1],
                "name": f[2],
                "phone": f[3],
                "email": f[4],
                "address": f[5],
            }
            for f in cursor.fetchall()
        ]
        return jsonify({"success": True, "clientes": clientes})
    finally:
        cursor.close()
        conn.close()


@app.route("/api/clientes", methods=["POST"])
def crear_cliente():
    if "usuario" not in session:
        return jsonify({"success": False, "message": "No autenticado."}), 401

    datos = request.get_json(silent=True) or {}
    documento = datos.get("document", "").strip()
    nombre = datos.get("name", "").strip()
    if not documento or not nombre:
        return jsonify({"success": False, "message": "Documento y nombre son obligatorios."}), 400

    conn = get_connection()
    cursor = conn.cursor()
    try:
        cursor.execute("SELECT COUNT(*) FROM clientes WHERE documento = :1", [documento])
        if cursor.fetchone()[0] > 0:
            return jsonify({"success": False, "message": "Ya existe un cliente con ese documento."}), 409

        cursor.execute(
            """
            INSERT INTO clientes (nombre, documento, telefono, email, direccion)
            VALUES (:1, :2, :3, :4, :5)
            """,
            [
                nombre,
                documento,
                datos.get("phone", "").strip() or None,
                datos.get("email", "").strip() or None,
                datos.get("address", "").strip() or None,
            ],
        )
        conn.commit()
        return jsonify({"success": True, "message": "Cliente guardado."}), 201
    finally:
        cursor.close()
        conn.close()


@app.route("/api/clientes/<int:id_cliente>", methods=["DELETE"])
def eliminar_cliente(id_cliente):
    if session.get("rol") != "admin":
        return jsonify({"success": False, "message": "Solo administradores."}), 403

    conn = get_connection()
    cursor = conn.cursor()
    try:
        cursor.execute("DELETE FROM clientes WHERE id_cliente = :1", [id_cliente])
        conn.commit()
        return jsonify({"success": True, "message": "Cliente eliminado."})
    except oracledb.IntegrityError:
        conn.rollback()
        return jsonify({"success": False, "message": "No se puede eliminar porque tiene ventas asociadas."}), 409
    finally:
        cursor.close()
        conn.close()

#Cajas
@app.route("/api/cajas", methods=["GET"])
def listar_cajas():
    if "usuario" not in session:
        return jsonify({"success": False, "message": "No autenticado."}), 401

    conn = get_connection()
    cursor = conn.cursor()
    try:
        cursor.execute(
            """
            SELECT c.id_caja, u.nombre, c.monto_inicial, c.estado,
                   TO_CHAR(c.fecha_apertura, 'YYYY-MM-DD HH24:MI'),
                   c.total_ventas, c.ventas_efectivo, c.ventas_tarjeta,
                   c.ventas_transferencia, c.total_esperado, c.diferencia
            FROM cajas c
            JOIN usuarios u ON c.id_usuario = u.id_usuario
            ORDER BY c.id_caja DESC
            """
        )
        cajas = [
            {
                "id": f[0],
                "cashier": f[1],
                "base": float(f[2]),
                "status": "Abierta" if f[3] == "ABIERTA" else "Cerrada",
                "openedAt": f[4],
                "totalSales": float(f[5]),
                "cashSales": float(f[6]),
                "cardSales": float(f[7]),
                "transferSales": float(f[8]),
                "expectedTotal": float(f[9]),
                "difference": float(f[10]),
            }
            for f in cursor.fetchall()
        ]
        return jsonify({"success": True, "cajas": cajas})
    finally:
        cursor.close()
        conn.close()


@app.route("/api/cajas/abrir", methods=["POST"])
def abrir_caja():
    if "usuario" not in session:
        return jsonify({"success": False, "message": "No autenticado."}), 401

    datos = request.get_json(silent=True) or {}
    id_cajero = int(datos.get("userId") or session.get("id_usuario"))

    conn = get_connection()
    cursor = conn.cursor()
    try:
        cursor.callproc(
            "PKG_SGV_GAMING.SP_ABRIR_CAJA",
            [id_cajero, float(datos.get("base", 0))],
        )
        conn.commit()
        return jsonify({"success": True, "message": "Caja abierta."}), 201
    except oracledb.Error as e:
        conn.rollback()
        return jsonify({"success": False, "message": mensaje_oracle(e)}), 400
    finally:
        cursor.close()
        conn.close()


@app.route("/api/cajas/<int:id_caja>/cerrar", methods=["PATCH"])
def cerrar_caja(id_caja):
    if "usuario" not in session:
        return jsonify({"success": False, "message": "No autenticado."}), 401

    datos = request.get_json(silent=True) or {}
    contado = float(datos["countedCash"]) if datos.get("countedCash") not in (None, "") else None

    conn = get_connection()
    cursor = conn.cursor()
    try:
        cursor.callproc("PKG_SGV_GAMING.SP_CERRAR_CAJA", [id_caja, contado])
        conn.commit()
        return jsonify({"success": True, "message": "Caja cerrada."})
    except oracledb.Error as e:
        conn.rollback()
        return jsonify({"success": False, "message": mensaje_oracle(e)}), 400
    finally:
        cursor.close()
        conn.close()

#Ventas y Fracturas
@app.route("/api/facturas", methods=["GET"])
def listar_facturas():
    if "usuario" not in session:
        return jsonify({"success": False, "message": "No autenticado."}), 401

    conn = get_connection()
    cursor = conn.cursor()
    try:
        cursor.execute(
            """
            SELECT
                f.numero_factura,
                f.id_factura,
                TO_CHAR(v.fecha_venta, 'YYYY-MM-DD') AS fecha,
                TO_CHAR(v.fecha_venta, 'DD/MM/YYYY HH24:MI') AS fecha_hora,
                c.id_cliente,
                c.nombre AS cliente_nombre,
                c.documento AS cliente_documento,
                u.nombre AS cajero_nombre,
                v.subtotal,
                v.impuestos,
                v.total,
                f.estado,
                NVL(SUM((p.precio_venta - p.precio_compra) * dv.cantidad), 0) AS ganancia,
                v.metodo_pago,
                NVL(LISTAGG(p.nombre || ' (x' || dv.cantidad || ')', ', ')
                    WITHIN GROUP (ORDER BY dv.id_detalle), 'Producto') AS producto_nombre,
                NVL(SUM(dv.cantidad), 1) AS cantidad,
                v.id_venta
            FROM facturas f
            JOIN ventas v ON f.id_venta = v.id_venta
            JOIN clientes c ON v.id_cliente = c.id_cliente
            JOIN usuarios u ON v.id_usuario = u.id_usuario
            LEFT JOIN detalle_ventas dv ON v.id_venta = dv.id_venta
            LEFT JOIN productos p ON dv.id_producto = p.id_producto
            GROUP BY f.numero_factura, f.id_factura, v.fecha_venta,
                     c.id_cliente, c.nombre, c.documento, u.nombre,
                     v.subtotal, v.impuestos, v.total, f.estado,
                     v.metodo_pago, v.id_venta
            ORDER BY f.id_factura ASC
            """
        )
        filas = cursor.fetchall()

        cursor.execute(
            """
            SELECT dv.id_venta, dv.cantidad, p.nombre, dv.subtotal
            FROM detalle_ventas dv
            JOIN productos p ON dv.id_producto = p.id_producto
            ORDER BY dv.id_detalle ASC
            """
        )
        detalles_por_venta = {}
        for id_v, cant, nom, sub in cursor.fetchall():
            detalles_por_venta.setdefault(id_v, []).append({
                "quantity": int(cant),
                "name": nom,
                "subtotal": float(sub),
            })

        facturas = [
            {
                "id": fila[0],
                "rawId": fila[1],
                "date": fila[2],
                "dateTime": fila[3],
                "clientId": fila[4],
                "clientName": fila[5],
                "clientDocument": fila[6],
                "cashierName": fila[7],
                "subtotal": float(fila[8]),
                "taxes": float(fila[9]),
                "total": float(fila[10]),
                "status": fila[11],
                "profit": float(fila[12]),
                "payment": fila[13],
                "productName": fila[14],
                "quantity": int(fila[15]),
                "items": detalles_por_venta.get(fila[16], []),
            }
            for fila in filas
        ]
        return jsonify({"success": True, "facturas": facturas})
    finally:
        cursor.close()
        conn.close()


@app.route("/api/ventas", methods=["POST"])
def registrar_venta():
    if "usuario" not in session:
        return jsonify({"success": False, "message": "No autenticado."}), 401

    datos = request.get_json(silent=True) or {}
    items = datos.get("items") or [
        {"productId": datos.get("productId", 0), "quantity": datos.get("quantity", 1)}
    ]
    client_id = int(datos["clientId"]) if datos.get("clientId") else None
    metodo_pago = datos.get("payment", "EFECTIVO")

    prod_ids = [int(it["productId"]) for it in items if int(it.get("productId", 0)) > 0]
    cantidades = [int(it["quantity"]) for it in items if int(it.get("productId", 0)) > 0]

    if not prod_ids:
        return jsonify({"success": False, "message": "Selecciona al menos un producto."}), 400

    conn = get_connection()
    cursor = conn.cursor()
    try:
        arr_prod = cursor.arrayvar(int, prod_ids)
        arr_cant = cursor.arrayvar(int, cantidades)
        num_factura_var = cursor.var(str)

        cursor.callproc(
            "PKG_SGV_GAMING.SP_REGISTRAR_VENTA_CARRITO",
            [
                arr_prod,
                arr_cant,
                client_id,
                session.get("id_usuario"),
                metodo_pago,
                num_factura_var,
            ],
        )
        conn.commit()
        return jsonify({
            "success": True,
            "message": f"Venta registrada y factura {num_factura_var.getvalue()} guardada.",
        }), 201
    except oracledb.Error as e:
        conn.rollback()
        return jsonify({"success": False, "message": mensaje_oracle(e)}), 400
    finally:
        cursor.close()
        conn.close()

#Verificar Sesion
@app.route("/api/session", methods=["GET"])
def verificar_sesion():
    if "usuario" not in session:
        return jsonify({
            "authenticated": False
        }), 401

    return jsonify({
        "authenticated": True,
        "id_usuario": session.get("id_usuario"),
        "username": session["usuario"],
        "role": session["rol"]
    })

#Gestion de usuarios
@app.route("/api/usuarios", methods=["GET"])
def listar_usuarios():
    if session.get("rol") != "admin":
        return jsonify({"success": False, "message": "Acceso no autorizado."}), 403

    conn = get_connection()
    cursor = conn.cursor()
    try:
        cursor.execute(
            """
            SELECT id_usuario, nombre, username, rol, estado
            FROM usuarios
            ORDER BY id_usuario ASC
            """
        )
        usuarios = [
            {
                "id": fila[0],
                "name": fila[1],
                "username": fila[2],
                "role": "Administrador" if fila[3] == "ADMINISTRADOR" else "Cajero",
                "status": "Activo" if fila[4] == "ACTIVO" else "Inactivo",
            }
            for fila in cursor.fetchall()
        ]
        return jsonify({"success": True, "usuarios": usuarios})
    finally:
        cursor.close()
        conn.close()


@app.route("/api/usuarios", methods=["POST"])
def crear_usuario():
    if session.get("rol") != "admin":
        return jsonify({"success": False, "message": "Acceso no autorizado."}), 403

    datos = request.get_json(silent=True) or {}
    nombre = datos.get("name", "").strip()
    username = datos.get("username", "").strip()
    password = datos.get("password", "")
    rol_entrada = datos.get("role", "").strip()

    if not nombre or not username or not password:
        return jsonify({
            "success": False,
            "message": "Completa nombre, usuario y contraseña."
        }), 400

    if len(password) < 4:
        return jsonify({
            "success": False,
            "message": "La contraseña debe tener al menos 4 caracteres."
        }), 400

    rol_oracle = "ADMINISTRADOR" if rol_entrada == "Administrador" else "CAJERO"

    conn = get_connection()
    cursor = conn.cursor()
    try:
        cursor.execute(
            "SELECT COUNT(*) FROM usuarios WHERE LOWER(username) = LOWER(:1)",
            [username],
        )
        if cursor.fetchone()[0] > 0:
            return jsonify({
                "success": False,
                "message": "Ese nombre de usuario ya existe."
            }), 409

        cursor.execute(
            """
            INSERT INTO usuarios (nombre, username, contrasena, rol, estado)
            VALUES (:1, :2, :3, :4, 'ACTIVO')
            """,
            [nombre, username, hash_sha256(password), rol_oracle],
        )

        cursor.execute(
            """
            INSERT INTO auditoria (id_usuario, accion, tabla_afectada, descripcion)
            VALUES (:1, 'CREAR_USUARIO', 'USUARIOS', :2)
            """,
            [session.get("id_usuario"), f"Creación de usuario {username} ({rol_oracle})"],
        )
        conn.commit()

        return jsonify({
            "success": True,
            "message": f"Usuario '{username}' creado con éxito."
        }), 201
    except oracledb.Error as error:
        conn.rollback()
        return jsonify({"success": False, "message": str(error)}), 500
    finally:
        cursor.close()
        conn.close()


@app.route("/api/usuarios/<int:id_usuario>/estado", methods=["PATCH"])
def cambiar_estado_usuario(id_usuario):
    if session.get("rol") != "admin":
        return jsonify({"success": False, "message": "Acceso no autorizado."}), 403

    if id_usuario == session.get("id_usuario"):
        return jsonify({
            "success": False,
            "message": "No puedes desactivar tu propia cuenta en sesión."
        }), 400

    conn = get_connection()
    cursor = conn.cursor()
    try:
        cursor.execute("SELECT username, estado FROM usuarios WHERE id_usuario = :1", [id_usuario])
        fila = cursor.fetchone()
        if not fila:
            return jsonify({"success": False, "message": "Usuario no encontrado."}), 404

        username, estado_actual = fila
        nuevo_estado = "INACTIVO" if estado_actual == "ACTIVO" else "ACTIVO"

        cursor.execute(
            "UPDATE usuarios SET estado = :1 WHERE id_usuario = :2",
            [nuevo_estado, id_usuario],
        )
        cursor.execute(
            """
            INSERT INTO auditoria (id_usuario, accion, tabla_afectada, id_registro, descripcion)
            VALUES (:1, 'CAMBIO_ESTADO_USUARIO', 'USUARIOS', :2, :3)
            """,
            [session.get("id_usuario"), id_usuario, f"{username} cambiado a {nuevo_estado}"],
        )
        conn.commit()
        return jsonify({"success": True, "message": f"Usuario {nuevo_estado.lower()}."})
    finally:
        cursor.close()
        conn.close()


@app.route("/api/usuarios/<int:id_usuario>", methods=["DELETE"])
def eliminar_usuario(id_usuario):
    if session.get("rol") != "admin":
        return jsonify({"success": False, "message": "Acceso no autorizado."}), 403

    if id_usuario == session.get("id_usuario"):
        return jsonify({
            "success": False,
            "message": "No puedes eliminar tu propio usuario activo."
        }), 400

    conn = get_connection()
    cursor = conn.cursor()
    try:
        cursor.execute("SELECT username FROM usuarios WHERE id_usuario = :1", [id_usuario])
        fila = cursor.fetchone()
        if not fila:
            return jsonify({"success": False, "message": "Usuario no encontrado."}), 404

        username = fila[0]
        cursor.execute("DELETE FROM usuarios WHERE id_usuario = :1", [id_usuario])
        cursor.execute(
            """
            INSERT INTO auditoria (id_usuario, accion, tabla_afectada, id_registro, descripcion)
            VALUES (:1, 'ELIMINAR_USUARIO', 'USUARIOS', :2, :3)
            """,
            [session.get("id_usuario"), id_usuario, f"Eliminación de usuario {username}"],
        )
        conn.commit()
        return jsonify({"success": True, "message": "Usuario eliminado."})
    except oracledb.IntegrityError:
        conn.rollback()
        return jsonify({
            "success": False,
            "message": "No se puede eliminar porque tiene registros asociados; usa Desactivar."
        }), 409
    finally:
        cursor.close()
        conn.close()

#Cerrar Sesión
@app.route("/api/logout", methods=["POST"])
def logout():
    session.clear()
    return jsonify({
        "success": True,
        "message": "Sesión cerrada correctamente."
    })

#Ejecucion
def iniciar_servidor():
    app.run(host="127.0.0.1", port=5000, debug=False, use_reloader=False)

def esperar_servidor(host="127.0.0.1", port=5000):
    while True:
        try:
            with socket.create_connection((host, port), timeout=0.5):
                break
        except OSError:
            pass

if __name__ == "__main__":
    hilo_flask = threading.Thread(target=iniciar_servidor, daemon=True)
    hilo_flask.start()
    esperar_servidor()

    webview.create_window(
        title="SGV Gaming - Sistema de Ventas",
        url="http://127.0.0.1:5000/html/login.html",
        width=1366,
        height=768,
        min_size=(1024, 650)
    )
    webview.start()