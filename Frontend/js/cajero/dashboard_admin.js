(async function iniciarDashboardAdmin() {
    "use strict";

    console.log("SGV GAMING: iniciando dashboard...");

    
    // 1. Verificar sesión
    try {
        const response = await fetch("/api/session", {
            method: "GET",
            credentials: "same-origin"
        });

        if (!response.ok) {
            window.location.replace("/html/login.html");
            return;
        }

        const session = await response.json();

        if (!session.authenticated || session.role !== "admin") {
            window.location.replace("/html/login.html");
            return;
        }

        console.log("Administrador verificado:", session.username);

    } catch (error) {
        console.error("Error verificando sesión:", error);
        window.location.replace("/html/login.html");
        return;
    }

    // 2. Elementos principales
    const sectionTitle = document.getElementById("section-title");
    const mainPanel = document.getElementById("main-panel");
    const navItems = document.querySelectorAll(".nav-item");
    const logoutButton = document.getElementById("logout-button");
    const notificationButton = document.querySelector(".icon-button");

    if (!sectionTitle || !mainPanel) {
        console.error("No se encontraron los elementos del dashboard.");
        return;
    }

    // 3. Datos hacia Backend
    const data = {
        products: [],
        clients: [],
        cashRegisters: [],
        invoices: [],
        users: []
    };

    async function fetchSeguro(url) {
        try {
            const res = await fetch(url, { credentials: "same-origin" });
            if (!res.ok) return null;
            return await res.json();
        } catch {
            return null;
        }
    }

    async function cargarTodoDesdeOracle() {
        const [dProd, dCli, dCaj, dFac, dUsr] = await Promise.all([
            fetchSeguro("/api/productos"),
            fetchSeguro("/api/clientes"),
            fetchSeguro("/api/cajas"),
            fetchSeguro("/api/facturas"),
            fetchSeguro("/api/usuarios")
        ]);

        if (dProd?.success) data.products = dProd.productos;
        if (dCli?.success) data.clients = dCli.clientes;
        if (dCaj?.success) data.cashRegisters = dCaj.cajas;
        if (dFac?.success) data.invoices = dFac.facturas;
        if (dUsr?.success) data.users = dUsr.usuarios;
    }

    // 4. Funciones
    function escapeHTML(value) {
        return String(value ?? "").replace(/[&<>"']/g, character => ({
            "&": "&amp;",
            "<": "&lt;",
            ">": "&gt;",
            '"': "&quot;",
            "'": "&#039;"
        })[character]);
    }

    function money(value) {
        return "$ " + Number(value || 0).toLocaleString("es-CO");
    }

    function today() {
        return new Date().toLocaleDateString("en-CA");
    }

    function toast(message, type = "success") {
        let region = document.querySelector(".sgv-toast-region");

        if (!region) {
            region = document.createElement("div");
            region.className = "sgv-toast-region";
            region.setAttribute("aria-live", "polite");
            document.body.appendChild(region);
        }

        const element = document.createElement("div");
        element.className = `sgv-toast ${type}`;
        element.textContent = message;

        region.appendChild(element);

        setTimeout(() => {
            element.classList.add("leaving");
            setTimeout(() => element.remove(), 250);
        }, 2800);
    }

    function emptyRow(columns, message = "Todavía no hay registros") {
        return `
            <tr>
                <td colspan="${columns}" class="empty-message">
                    ${escapeHTML(message)}
                </td>
            </tr>
        `;
    }

    function statCard(title, value, description = "") {
        return `
            <article class="generic-card">
                <h3>${escapeHTML(title)}</h3>
                <strong>${escapeHTML(value)}</strong>
                <small>${escapeHTML(description)}</small>
            </article>
        `;
    }

    function tableSection(title, headers, rows, emptyMessage) {
        return `
            <section class="section-card">
                <header class="section-header">
                    <h2>${escapeHTML(title)}</h2>
                </header>

                <div class="table-container">
                    <table class="empty-table">
                        <thead>
                            <tr>
                                ${headers.map(header =>
            `<th>${escapeHTML(header)}</th>`
        ).join("")}
                            </tr>
                        </thead>

                        <tbody>
                            ${rows.length
                ? rows.join("")
                : emptyRow(headers.length, emptyMessage)}
                        </tbody>
                    </table>
                </div>
            </section>
        `;
    }

    function formSection(title, content, submitText = "Guardar") {
        return `
            <section class="section-card">
                <header class="section-header">
                    <h2>${escapeHTML(title)}</h2>
                </header>

                <form class="sgv-form" data-form="${escapeHTML(title)}">
                    <div class="form-grid">
                        ${content}
                    </div>

                    <div class="form-actions">
                        <button class="action-button primary-button" type="submit">
                            ${escapeHTML(submitText)}
                        </button>
                    </div>
                </form>
            </section>
        `;
    }

    function field(label, name, type = "text", required = true, extra = "") {
        return `
            <div class="form-group">
                <label for="${escapeHTML(name)}">${escapeHTML(label)}</label>
                <input
                    id="${escapeHTML(name)}"
                    name="${escapeHTML(name)}"
                    type="${escapeHTML(type)}"
                    ${required ? "required" : ""}
                    ${extra}
                >
            </div>
        `;
    }

    function selectField(label, name, options, required = true) {
        return `
            <div class="form-group">
                <label for="${escapeHTML(name)}">${escapeHTML(label)}</label>
                <select id="${escapeHTML(name)}" name="${escapeHTML(name)}"
                    ${required ? "required" : ""}>
                    ${options.map(option => `
                        <option value="${escapeHTML(option.value)}">
                            ${escapeHTML(option.label)}
                        </option>
                    `).join("")}
                </select>
            </div>
        `;
    }

    function formData(form) {
        return Object.fromEntries(new FormData(form).entries());
    }

    // 5. Sonidos del menú
    let audioContext = null;

    function playMenuSound() {
        try {
            const AudioContextClass =
                window.AudioContext || window.webkitAudioContext;

            if (!AudioContextClass) return;

            if (!audioContext) {
                audioContext = new AudioContextClass();
            }

            if (audioContext.state === "suspended") {
                audioContext.resume();
            }

            const oscillator = audioContext.createOscillator();
            const gain = audioContext.createGain();

            oscillator.type = "square";
            oscillator.frequency.value = 660;

            gain.gain.setValueAtTime(0.035, audioContext.currentTime);
            gain.gain.exponentialRampToValueAtTime(
                0.001,
                audioContext.currentTime + 0.12
            );

            oscillator.connect(gain);
            gain.connect(audioContext.destination);

            oscillator.start();
            oscillator.stop(audioContext.currentTime + 0.12);

        } catch (error) {
            console.warn("Audio no disponible:", error);
        }
    }

    // 6. Dashboard
    function dashboardMarkup() {
        const ventasHoy = data.invoices.filter(invoice =>
            invoice.date === today()
        );

        const totalVentas = ventasHoy.reduce(
            (sum, invoice) => sum + Number(invoice.total), 0
        );

        const ganancia = ventasHoy.reduce(
            (sum, invoice) => sum + Number(invoice.profit || 0), 0
        );

        const stockBajo = data.products.filter(product =>
            Number(product.stock) <= Number(product.minimum)
        );

        return `
            <section class="kpi-grid">
                <article class="kpi-card">
                    <header><h2>Ventas de hoy</h2></header>
                    <strong class="kpi-value">${money(totalVentas)}</strong>
                </article>

                <article class="kpi-card">
                    <header><h2>Ganancia estimada</h2></header>
                    <strong class="kpi-value">${money(ganancia)}</strong>
                </article>

                <article class="kpi-card">
                    <header><h2>Facturas</h2></header>
                    <strong class="kpi-value">${data.invoices.length}</strong>
                </article>

                <article class="kpi-card">
                    <header><h2>Productos</h2></header>
                    <strong class="kpi-value">${data.products.length}</strong>
                </article>
            </section>

            ${tableSection(
            "ALERTAS DE STOCK BAJO",
            ["SKU", "Producto", "Plataforma", "Stock", "Mínimo"],
            stockBajo.map(product => `
                    <tr>
                        <td>${escapeHTML(product.sku)}</td>
                        <td>${escapeHTML(product.name)}</td>
                        <td>${escapeHTML(product.platform)}</td>
                        <td>${product.stock}</td>
                        <td>${product.minimum}</td>
                    </tr>
                `),
            "No hay productos registrados con stock bajo."
        )}
        `;
    }

    // 7. Sección caja
    function cajaMarkup() {
        const abiertas = data.cashRegisters.filter(item =>
            item.status === "Abierta"
        );

        const usuariosActivos = data.users.filter(u => u.status === "Activo");

        const opcionesCajero = usuariosActivos.length
            ? usuariosActivos.map(u => ({
                value: u.id,
                label: `${u.name} (${u.username}) - ${u.role}`
            }))
            : [{ value: "", label: "No hay usuarios activos disponibles" }];

        const rows = data.cashRegisters.map(item => `
            <tr>
                <td>${escapeHTML(item.id)}</td>
                <td>${escapeHTML(item.cashier)}</td>
                <td>${money(item.base)}</td>
                <td>${escapeHTML(item.status)}</td>
                <td>
                    ${item.status === "Abierta"
                ? `<button class="action-button danger-button"
                            data-action="close-cash" data-id="${escapeHTML(item.id)}">
                            Cerrar caja
                           </button>`
                : "Cerrada"}
                </td>
            </tr>
        `);

        return `
            <section class="generic-grid">
                ${statCard("Cajas registradas", data.cashRegisters.length)}
                ${statCard("Cajas abiertas", abiertas.length)}
                ${statCard("Cajas cerradas",
            data.cashRegisters.filter(item => item.status === "Cerrada").length)}
            </section>

            ${formSection("Abrir una caja", `
                ${selectField("Cajero asignado", "userId", opcionesCajero)}
                ${field("Monto inicial", "base", "number", true, 'min="0" step="1"')}
            `, "Abrir caja")}

            ${tableSection("Control de cajas",
                ["Número", "Cajero", "Monto inicial", "Estado", "Acción"],
                rows,
                "No hay cajas registradas."
            )}
        `;
    }

    // 8. Sección productos
    function productosMarkup() {
        const rows = data.products.map(product => `
            <tr>
                <td>${escapeHTML(product.sku)}</td>
                <td>${escapeHTML(product.name)}</td>
                <td>${escapeHTML(product.platform)}</td>
                <td>${money(product.price)}</td>
                <td>${product.stock}</td>
                <td>
                    <button class="action-button danger-button"
                        data-action="delete-product"
                        data-id="${escapeHTML(product.id)}">
                        Eliminar
                    </button>
                </td>
            </tr>
        `);

        return `
            <section class="generic-grid">
                ${statCard("Total de productos", data.products.length)}
                ${statCard("Unidades disponibles",
            data.products.reduce((sum, p) => sum + Number(p.stock), 0))}
                ${statCard("Stock bajo",
                data.products.filter(p => p.stock <= p.minimum).length)}
            </section>

            ${formSection("Registrar producto", `
                ${field("Código SKU", "sku")}
                ${field("Nombre del producto", "name")}
                ${field("Categoría", "category", "text", true, 'placeholder="Consolas, Videojuegos, Accesorios"')}
                ${field("Plataforma", "platform", "text", true, 'placeholder="PS, Xbox, Nintendo, PC"')}
                ${field("Marca", "brand", "text", true, 'placeholder="Sony, Microsoft, Nintendo"')}
                ${field("Precio de venta", "price", "number", true, 'min="1" step="1"')}
                ${field("Costo del producto", "cost", "number", true, 'min="0" step="1"')}
                ${field("Cantidad inicial", "stock", "number", true, 'min="0" step="1"')}
                ${field("Stock mínimo", "minimum", "number", true, 'min="0" step="1"')}
            `, "Guardar producto")}

            ${tableSection("Listado de productos",
                ["SKU", "Producto", "Plataforma", "Precio", "Stock", "Acción"],
                rows,
                "Registra tu primer producto usando el formulario."
            )}
        `;
    }

    // 9. Sección clientes
    function clientesMarkup() {
        const rows = data.clients.map(client => `
            <tr>
                <td>${escapeHTML(client.id)}</td>
                <td>${escapeHTML(client.name)}</td>
                <td>${escapeHTML(client.document)}</td>
                <td>${escapeHTML(client.phone)}</td>
                <td>${escapeHTML(client.email)}</td>
                <td>
                    <button class="action-button danger-button"
                        data-action="delete-client"
                        data-id="${escapeHTML(client.id)}">
                        Eliminar
                    </button>
                </td>
            </tr>
        `);

        return `
            <section class="generic-grid">
                ${statCard("Clientes registrados", data.clients.length)}
                ${statCard("Contactos con correo",
            data.clients.filter(c => c.email).length)}
                ${statCard("Clientes con compras",
                new Set(data.invoices.map(i => i.clientId)).size)}
            </section>

            ${formSection("Registrar cliente", `
                ${field("Nombre completo", "name")}
                ${field("Documento", "document")}
                ${field("Teléfono", "phone", "tel")}
                ${field("Correo electrónico", "email", "email", false)}
            `, "Guardar cliente")}

            ${tableSection("Directorio de clientes",
                ["Código", "Nombre", "Documento", "Teléfono", "Correo", "Acción"],
                rows,
                "Todavía no hay clientes registrados."
            )}
        `;
    }

    // 10. Sección inventario
    function inventarioMarkup() {
        const rows = data.products.map(product => `
            <tr>
                <td>${escapeHTML(product.sku)}</td>
                <td>${escapeHTML(product.name)}</td>
                <td>${product.stock}</td>
                <td>${product.minimum}</td>
                <td>
                    ${product.stock <= product.minimum
                ? '<span class="status-warning">Stock bajo</span>'
                : '<span class="status-success">Disponible</span>'}
                </td>
                <td>
                    <button class="action-button secondary-button"
                        data-action="add-stock"
                        data-id="${escapeHTML(product.id)}">
                        Añadir unidades
                    </button>
                </td>
            </tr>
        `);

        return `
            <section class="generic-grid">
                ${statCard("Referencias", data.products.length)}
                ${statCard("Unidades totales",
            data.products.reduce((sum, p) => sum + Number(p.stock), 0))}
                ${statCard("Referencias agotadas",
                data.products.filter(p => Number(p.stock) === 0).length)}
            </section>

            ${tableSection("Inventario de productos",
                ["SKU", "Producto", "Stock actual", "Stock mínimo", "Estado", "Acción"],
                rows,
                "Primero registra productos para controlar el inventario."
            )}
        `;
    }

    // 11. Sección de punto de venta
    function puntoVentaMarkup() {
        const availableProducts = data.products.filter(p => p.stock > 0);

        const productOptions = availableProducts.length
            ? availableProducts.map(p => ({
                value: p.id,
                label: `${p.name} - ${money(p.price)} (Stock: ${p.stock})`
            }))
            : [{ value: "", label: "No hay productos disponibles" }];

        const clientOptions = [
            { value: "", label: "Venta sin cliente registrado" },
            ...data.clients.map(c => ({
                value: c.id,
                label: `${c.name} - ${c.document}`
            }))
        ];

        return `
            <section class="generic-grid">
                ${statCard("Productos disponibles", availableProducts.length)}
                ${statCard("Clientes registrados", data.clients.length)}
                ${statCard("Ventas realizadas", data.invoices.length)}
            </section>

            ${formSection("Registrar venta", `
                ${selectField("Producto", "productId", productOptions)}
                ${field("Cantidad", "quantity", "number", true, 'min="1" step="1" value="1"')}
                ${selectField("Cliente", "clientId", clientOptions, false)}
                ${selectField("Método de pago", "payment", [
            { value: "EFECTIVO", label: "Efectivo" },
            { value: "TRANSFERENCIA", label: "Transferencia" },
            { value: "TARJETA", label: "Tarjeta" }
        ])}
            `, "Registrar venta")}

            ${tableSection("Últimas ventas",
            ["Factura", "Fecha", "Cliente", "Total", "Pago"],
            data.invoices.slice().reverse().slice(0, 10).map(invoice => `
                    <tr>
                        <td>${escapeHTML(invoice.id)}</td>
                        <td>${escapeHTML(invoice.dateTime)}</td>
                        <td>${escapeHTML(invoice.clientName)}</td>
                        <td>${money(invoice.total)}</td>
                        <td>${escapeHTML(invoice.payment)}</td>
                    </tr>
                `),
            "Las ventas registradas aparecerán aquí."
        )}
        `;
    }

    // 12. Sección facturas
    function facturasMarkup() {
        const rows = data.invoices.slice().reverse().map(invoice => `
            <tr>
                <td>${escapeHTML(invoice.id)}</td>
                <td>${escapeHTML(invoice.clientName)}</td>
                <td>${escapeHTML(invoice.dateTime)}</td>
                <td>${money(invoice.total)}</td>
                <td>${escapeHTML(invoice.payment)}</td>
                <td>
                    <button class="action-button secondary-button"
                        data-action="view-invoice"
                        data-id="${escapeHTML(invoice.id)}">
                        Ver detalle
                    </button>
                </td>
            </tr>
        `);

        const total = data.invoices.reduce(
            (sum, invoice) => sum + Number(invoice.total), 0
        );

        return `
            <section class="generic-grid">
                ${statCard("Facturas emitidas", data.invoices.length)}
                ${statCard("Total vendido", money(total))}
                ${statCard("Promedio por factura",
            money(data.invoices.length ? total / data.invoices.length : 0))}
            </section>

            ${tableSection("Historial de facturas",
                ["Número", "Cliente", "Fecha", "Total", "Pago", "Detalle"],
                rows,
                "Las facturas aparecerán después de registrar ventas."
            )}

            <section id="invoice-detail"></section>
        `;
    }

    // 13. Sección reportes
    function reportesMarkup() {
        const total = data.invoices.reduce(
            (sum, invoice) => sum + Number(invoice.total), 0
        );

        const todaySales = data.invoices.filter(i => i.date === today());

        const todayTotal = todaySales.reduce(
            (sum, invoice) => sum + Number(invoice.total), 0
        );

        const profit = data.invoices.reduce(
            (sum, invoice) => sum + Number(invoice.profit || 0), 0
        );

        const rows = data.invoices.slice().reverse().map(invoice => `
            <tr>
                <td>${escapeHTML(invoice.id)}</td>
                <td>${escapeHTML(invoice.date)}</td>
                <td>${escapeHTML(invoice.clientName)}</td>
                <td>${money(invoice.total)}</td>
                <td>${money(invoice.profit)}</td>
            </tr>
        `);

        return `
            <section class="generic-grid">
                ${statCard("Ventas acumuladas", money(total))}
                ${statCard("Ventas de hoy", money(todayTotal))}
                ${statCard("Ganancia estimada", money(profit))}
            </section>

            ${tableSection("Detalle de ventas",
            ["Factura", "Fecha", "Cliente", "Total", "Ganancia"],
            rows,
            "No hay ventas para generar reportes."
        )}

            <section class="section-card">
                <button class="action-button secondary-button"
                    data-action="export-report">
                    Exportar reporte CSV
                </button>
            </section>
        `;
    }

    // 14. Sección usuarios
    function usuariosMarkup() {
        const rows = data.users.map(user => `
            <tr>
                <td>${escapeHTML(user.username)}</td>
                <td>${escapeHTML(user.name)}</td>
                <td>${escapeHTML(user.role)}</td>
                <td>
                    <span class="${user.online ? "status-success" : "status-warning"}">
                        ${user.online ? "En línea" : "Desconectado"}
                    </span>
                </td>
                <td>
                    <span class="${user.status === "Activo" ? "status-success" : "status-warning"}">
                        ${escapeHTML(user.status)}
                    </span>
                </td>
                <td>
                    <button class="action-button secondary-button"
                        data-action="toggle-user"
                        data-id="${escapeHTML(user.id)}">
                        ${user.status === "Activo" ? "Desactivar" : "Activar"}
                    </button>
                    <button class="action-button danger-button"
                        data-action="delete-user"
                        data-id="${escapeHTML(user.id)}">
                        Eliminar
                    </button>
                </td>
            </tr>
        `);

        return `
            <section class="generic-grid">
                ${statCard("Usuarios registrados", data.users.length)}
                ${statCard("Administradores",
            data.users.filter(u => u.role === "Administrador").length)}
                ${statCard("Cajeros",
                data.users.filter(u => u.role === "Cajero").length)}
            </section>

            ${formSection("Registrar usuario", `
                ${field("Nombre completo", "name")}
                ${field("Nombre de usuario", "username")}
                ${field("Contraseña", "password", "password", true, 'minlength="4"')}
                ${selectField("Rol", "role", [
                    { value: "Cajero", label: "Cajero" },
                    { value: "Administrador", label: "Administrador" }
                ])}
            `, "Agregar usuario")}

            ${tableSection("Usuarios del sistema",
                ["Usuario", "Nombre", "Rol", "Sesión", "Cuenta", "Acción"],
                rows,
                "No hay usuarios registrados."
            )}
        `;
    }

    // 15. Mostrar secciones
    const sections = {
        "Dashboard": dashboardMarkup,
        "Caja": cajaMarkup,
        "Punto Venta": puntoVentaMarkup,
        "Facturas": facturasMarkup,
        "Productos": productosMarkup,
        "Clientes": clientesMarkup,
        "Inventario": inventarioMarkup,
        "Reportes": reportesMarkup,
        "Usuarios": usuariosMarkup
    };

    let currentSection = "Dashboard";

    function showSection(section) {
        if (!sections[section]) {
            console.warn("Sección no encontrada:", section);
            return;
        }

        currentSection = section;

        sectionTitle.textContent =
            section === "Dashboard"
                ? "DASHBOARD GLOBAL - ADMINISTRACIÓN"
                : `${section.toUpperCase()} - ADMINISTRACIÓN`;

        mainPanel.innerHTML = sections[section]();
        mainPanel.scrollTop = 0;
    }

    navItems.forEach(item => {
        item.addEventListener("click", () => {
            const section = item.dataset.section;

            if (!sections[section]) return;

            navItems.forEach(nav => {
                nav.classList.remove("active");
                nav.removeAttribute("aria-current");
            });

            item.classList.add("active");
            item.setAttribute("aria-current", "page");

            playMenuSound();
            showSection(section);
        });
    });

    // 16. Guardar formularios
    mainPanel.addEventListener("submit", async event => {
        const form = event.target.closest(".sgv-form");
        if (!form) return;

        event.preventDefault();

        const values = formData(form);
        let url = "";
        let payload = {};

        if (currentSection === "Productos") {
            url = "/api/productos";
            payload = {
                sku: values.sku.trim(),
                name: values.name.trim(),
                category: values.category.trim(),
                platform: values.platform.trim(),
                brand: values.brand.trim(),
                price: Number(values.price),
                cost: Number(values.cost),
                stock: Number(values.stock),
                minimum: Number(values.minimum)
            };
        } else if (currentSection === "Clientes") {
            url = "/api/clientes";
            payload = {
                name: values.name.trim(),
                document: values.document.trim(),
                phone: values.phone.trim(),
                email: values.email.trim()
            };
        } else if (currentSection === "Caja") {
            url = "/api/cajas/abrir";
            payload = {
                userId: Number(values.userId),
                base: Number(values.base)
            };
        } else if (currentSection === "Punto Venta") {
            url = "/api/ventas";
            payload = {
                productId: Number(values.productId),
                quantity: Number(values.quantity),
                clientId: values.clientId ? Number(values.clientId) : null,
                payment: values.payment
            };
        } else if (currentSection === "Usuarios") {
            url = "/api/usuarios";
            payload = {
                name: values.name.trim(),
                username: values.username.trim(),
                password: values.password,
                role: values.role
            };
        }

        if (!url) return;

        try {
            const response = await fetch(url, {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                credentials: "same-origin",
                body: JSON.stringify(payload)
            });
            const result = await response.json();

            if (!response.ok || !result.success) {
                toast(result.message || "No se pudo guardar.", "error");
                return;
            }

            toast(result.message || "Guardado correctamente.");
            await cargarTodoDesdeOracle();
            showSection(currentSection);
        } catch (error) {
            console.error("Error enviando datos:", error);
            toast("Error de conexión.", "error");
        }
    });

    // 17. Acciones de tabla
    mainPanel.addEventListener("click", async event => {
        const button = event.target.closest("[data-action]");
        if (!button) return;

        const action = button.dataset.action;
        const id = button.dataset.id;

        if (action === "delete-product") {
            if (!confirm("¿Eliminar este producto?")) return;

            try {
                const response = await fetch(`/api/productos/${id}`, {
                    method: "DELETE",
                    credentials: "same-origin"
                });
                const result = await response.json();

                if (!response.ok || !result.success) {
                    toast(result.message || "No se pudo eliminar el producto.", "error");
                    return;
                }

                toast(result.message || "Producto eliminado.");
                await cargarTodoDesdeOracle();
                showSection(currentSection);
            } catch {
                toast("Error de conexión.", "error");
            }
        }

        else if (action === "delete-client") {
            if (!confirm("¿Eliminar este cliente?")) return;

            try {
                const response = await fetch(`/api/clientes/${id}`, {
                    method: "DELETE",
                    credentials: "same-origin"
                });
                const result = await response.json();

                if (!response.ok || !result.success) {
                    toast(result.message || "No se pudo eliminar el cliente.", "error");
                    return;
                }

                toast(result.message || "Cliente eliminado.");
                await cargarTodoDesdeOracle();
                showSection(currentSection);
            } catch {
                toast("Error de conexión.", "error");
            }
        }

        else if (action === "toggle-user") {
            try {
                const response = await fetch(`/api/usuarios/${id}/estado`, {
                    method: "PATCH",
                    credentials: "same-origin"
                });
                const result = await response.json();

                if (!response.ok || !result.success) {
                    toast(result.message || "No se pudo cambiar el estado.", "error");
                    return;
                }

                toast(result.message);
                await cargarTodoDesdeOracle();
                showSection(currentSection);
            } catch {
                toast("Error de conexión.", "error");
            }
        }

        else if (action === "delete-user") {
            if (!confirm("¿Eliminar este usuario permanentemente?")) return;

            try {
                const response = await fetch(`/api/usuarios/${id}`, {
                    method: "DELETE",
                    credentials: "same-origin"
                });
                const result = await response.json();

                if (!response.ok || !result.success) {
                    toast(result.message || "No se pudo eliminar el usuario.", "error");
                    return;
                }

                toast(result.message || "Usuario eliminado.");
                await cargarTodoDesdeOracle();
                showSection(currentSection);
            } catch {
                toast("Error de conexión.", "error");
            }
        }

        else if (action === "close-cash") {
            if (!confirm("¿Deseas cerrar esta caja?")) return;

            try {
                const response = await fetch(`/api/cajas/${id}/cerrar`, {
                    method: "PATCH",
                    credentials: "same-origin"
                });
                const result = await response.json();

                if (!response.ok || !result.success) {
                    toast(result.message || "No se pudo cerrar la caja.", "error");
                    return;
                }

                toast(result.message || "Caja cerrada correctamente.");
                await cargarTodoDesdeOracle();
                showSection(currentSection);
            } catch {
                toast("Error de conexión.", "error");
            }
        }

        else if (action === "add-stock") {
            const amount = prompt("¿Cuántas unidades deseas agregar?");
            if (amount === null) return;

            const quantity = Number(amount);
            if (!Number.isInteger(quantity) || quantity <= 0) {
                toast("Introduce una cantidad entera mayor que cero.", "error");
                return;
            }

            try {
                const response = await fetch(`/api/productos/${id}/stock`, {
                    method: "PATCH",
                    headers: { "Content-Type": "application/json" },
                    credentials: "same-origin",
                    body: JSON.stringify({ quantity })
                });
                const result = await response.json();

                if (!response.ok || !result.success) {
                    toast(result.message || "No se pudo actualizar el stock.", "error");
                    return;
                }

                toast(result.message || "Inventario actualizado.");
                await cargarTodoDesdeOracle();
                showSection(currentSection);
            } catch {
                toast("Error de conexión.", "error");
            }
        }

        else if (action === "view-invoice") {
            const invoice = data.invoices.find(i => String(i.id) === String(id));
            if (!invoice) return;

            const detail = document.getElementById("invoice-detail");
            detail.innerHTML = `
                <section class="section-card">
                    <header class="section-header">
                        <h2>Detalle de factura</h2>
                    </header>
                    <p><strong>Número:</strong> ${escapeHTML(invoice.id)}</p>
                    <p><strong>Producto:</strong> ${escapeHTML(invoice.productName)}</p>
                    <p><strong>Cantidad:</strong> ${invoice.quantity}</p>
                    <p><strong>Cliente:</strong> ${escapeHTML(invoice.clientName)}</p>
                    <p><strong>Fecha:</strong> ${escapeHTML(invoice.dateTime)}</p>
                    <p><strong>Pago:</strong> ${escapeHTML(invoice.payment)}</p>
                    <p><strong>Total:</strong> ${money(invoice.total)}</p>
                </section>
            `;
            detail.scrollIntoView({ behavior: "smooth" });
        }

        else if (action === "export-report") {
            exportReport();
        }
    });

    // 18. Exportar reporte (en archivo Excel)
    function exportReport() {
        if (!data.invoices.length) {
            toast("No hay ventas para exportar.", "warning");
            return;
        }

        const rows = [
            ["Factura", "Fecha", "Cliente", "Producto", "Cantidad",
                "Total", "Ganancia", "Pago"],
            ...data.invoices.map(invoice => [
                invoice.id,
                invoice.date,
                invoice.clientName,
                invoice.productName,
                invoice.quantity,
                invoice.total,
                invoice.profit,
                invoice.payment
            ])
        ];

        const csv = "\uFEFF" + rows.map(row =>
            row.map(value =>
                `"${String(value ?? "").replace(/"/g, '""')}"`
            ).join(";")
        ).join("\n");

        const blob = new Blob([csv], {
            type: "text/csv;charset=utf-8;"
        });

        const url = URL.createObjectURL(blob);
        const link = document.createElement("a");

        link.href = url;
        link.download = "reporte_sgv_gaming.csv";
        link.click();

        URL.revokeObjectURL(url);

        toast("Reporte exportado.");
    }

    // 19. Notificaciones
    if (notificationButton) {
        notificationButton.addEventListener("click", () => {
            const stockBajo = data.products.filter(p => Number(p.stock) <= Number(p.minimum));
            if (stockBajo.length > 0) {
                toast(`Tienes ${stockBajo.length} producto(s) con stock bajo.`, "warning");
            } else {
                toast("No tienes nuevas notificaciones.", "warning");
            }
        });
    }

    // 20. Cerrar sesión
    if (logoutButton) {
        logoutButton.addEventListener("click", async () => {
            logoutButton.disabled = true;

            try {
                const response = await fetch("/api/logout", {
                    method: "POST",
                    credentials: "same-origin"
                });

                if (!response.ok) {
                    throw new Error("No se pudo cerrar la sesión.");
                }

                window.location.replace("/html/login.html");

            } catch (error) {
                console.error("Error cerrando sesión:", error);
                logoutButton.disabled = false;
                toast("No se pudo cerrar la sesión. Intenta nuevamente.", "error");
            }
        });
    }

    // 21. Inicio del Dashboard
    await cargarTodoDesdeOracle();
    showSection("Dashboard");

    const dashboardButton = document.querySelector(
        '.nav-item[data-section="Dashboard"]'
    );

    if (dashboardButton) {
        navItems.forEach(item => {
            item.classList.remove("active");
            item.removeAttribute("aria-current");
        });

        dashboardButton.classList.add("active");
        dashboardButton.setAttribute("aria-current", "page");
    }

    console.log("SGV GAMING: dashboard conectado correctamente.");

})();