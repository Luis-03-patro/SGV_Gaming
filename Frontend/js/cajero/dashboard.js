console.log("DASHBOARD CAJERO JS CARGADO");

(async function iniciarDashboardCajero() {
    "use strict";

    // 1. Verificar sesión
    let sesionActual = null;
    try {
        const response = await fetch("/api/session", {
            method: "GET",
            credentials: "same-origin"
        });

        if (!response.ok) {
            window.location.replace("/html/login.html");
            return;
        }

        sesionActual = await response.json();

        if (!sesionActual.authenticated || sesionActual.role !== "cajero") {
            window.location.replace("/html/login.html");
            return;
        }
    } catch (error) {
        console.error("Error verificando sesión:", error);
        window.location.replace("/html/login.html");
        return;
    }

    // 2. Referencias del DOM y estado sincronizado con la base de datos
    const sectionTitle = document.getElementById("section-title");
    const mainPanel = document.getElementById("main-panel");
    const navItems = document.querySelectorAll(".nav-item");
    const cashierNameEl = document.getElementById("cashier-name");

    const cashierName = sesionActual.name || sesionActual.username || "Cajero";
    if (cashierNameEl) {
        cashierNameEl.textContent = cashierName;
    }

    const data = {
        products: [],
        clients: [],
        cashRegisters: [],
        invoices: []
    };

    let cart = [];
    let selectedPlatforms = new Set();
    let clientSearchTerm = "";
    let selectedClientDoc = "";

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
        const [dProd, dCli, dCaj, dFac] = await Promise.all([
            fetchSeguro("/api/productos"),
            fetchSeguro("/api/clientes"),
            fetchSeguro("/api/cajas"),
            fetchSeguro("/api/facturas")
        ]);

        if (dProd?.success) data.products = dProd.productos;
        if (dCli?.success) data.clients = dCli.clientes;
        if (dCaj?.success) data.cashRegisters = dCaj.cajas;
        if (dFac?.success) data.invoices = dFac.facturas;
    }

    function escapeHTML(value) {
        return String(value ?? "").replace(/[&<>"']/g, ch => ({
            "&": "&amp;",
            "<": "&lt;",
            ">": "&gt;",
            '"': "&quot;",
            "'": "&#039;"
        })[ch]);
    }

    function money(value) {
        return "$ " + Number(value || 0).toLocaleString("es-CO");
    }

    function today() {
        return new Date().toLocaleDateString("en-CA");
    }

    function nowFormatted() {
        const d = new Date();
        const pad = n => String(n).padStart(2, "0");
        return `${pad(d.getDate())}/${pad(d.getMonth() + 1)}/${d.getFullYear()} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
    }

    function buscarClientePorEntrada(valor) {
        const q = String(valor ?? "").trim();
        if (!q) return null;
        const qLower = q.toLowerCase();

        return data.clients.find(c =>
            String(c.document ?? "").trim() === q ||
            String(c.name ?? "").trim().toLowerCase() === qLower
        ) || null;
    }

    function toast(message, type = "success") {
        let region = document.querySelector(".sgv-toast-region");
        if (!region) {
            region = document.createElement("div");
            region.className = "sgv-toast-region";
            region.style.cssText = "position:fixed;bottom:20px;right:20px;z-index:9999;display:flex;flex-direction:column;gap:8px;";
            document.body.appendChild(region);
        }

        const el = document.createElement("div");
        el.className = `sgv-toast ${type}`;
        el.style.cssText = `padding:12px 16px;border:1px solid rgba(255,255,255,.25);font-family:inherit;font-size:.82rem;color:#fff;box-shadow:0 8px 24px rgba(0,0,0,.6);background:${
            type === "error" ? "#991b1b" : type === "warning" ? "#92400e" : "#166534"
        };`;
        el.textContent = message;
        region.appendChild(el);

        setTimeout(() => el.remove(), 3000);
    }

    function playArcade(soundName) {
        if (window.SGVArcadeAudio && typeof window.SGVArcadeAudio.play === "function") {
            window.SGVArcadeAudio.play(soundName);
        }
    }

    const navigationSounds = {
        "Dashboard": "dashboardSelect",
        "Caja": "coinInsert",
        "Punto Venta": "purchaseConfirm",
        "Facturas": "invoicePrint",
        "Clientes": "characterSelect"
    };

    // 3. Vistas arcade originales conectadas a la base de datos
    function dashboardMarkup() {
        const ventasHoy = data.invoices.filter(inv => inv.date === today());
        const totalHoy = ventasHoy.reduce((sum, inv) => sum + Number(inv.total), 0);
        const cajaAbierta = data.cashRegisters.find(c => c.status === "Abierta");
        const stockBajo = data.products.filter(p => Number(p.stock) <= Number(p.minimum));

        const rowsStockBajo = stockBajo.length
            ? stockBajo.map(p => `
                <tr>
                    <td>${escapeHTML(p.sku)}</td>
                    <td>${escapeHTML(p.name)}</td>
                    <td>${escapeHTML(p.platform)}</td>
                    <td>${p.stock}</td>
                    <td>${p.minimum}</td>
                </tr>
            `).join("")
            : `<tr><td colspan="5" class="empty-row">Sin alertas de stock</td></tr>`;

        return `
            <section class="kpi-grid" aria-label="Resumen del turno">
                <article class="kpi-card"><div class="kpi-copy"><span>Mis ventas hoy</span><strong>${money(totalHoy)}</strong></div><span class="kpi-tag">VENTAS</span></article>
                <article class="kpi-card"><div class="kpi-copy"><span>Facturas hoy</span><strong>${ventasHoy.length}</strong></div><span class="kpi-tag">FACTURAS</span></article>
                <article class="kpi-card"><div class="kpi-copy"><span>Mi caja</span><strong>${cajaAbierta ? "ABIERTA" : "CERRADA"}</strong></div><span class="kpi-tag">${cajaAbierta ? "#" + String(cajaAbierta.id).padStart(2, "0") : "--"}</span></article>
            </section>

            <section class="section-card alert-card">
                <header class="section-header"><h2>ALERTAS DE STOCK BAJO EN TIENDA</h2></header>
                <div class="table-wrap">
                    <table>
                        <thead><tr><th>SKU</th><th>Producto</th><th>Plataforma</th><th>Stock</th><th>Mínimo</th></tr></thead>
                        <tbody>${rowsStockBajo}</tbody>
                    </table>
                </div>
            </section>
        `;
    }

    function cajaMarkup() {
        const cajaAbierta = data.cashRegisters.find(c => c.status === "Abierta");

        return `
            <section class="cash-section">
                <header class="section-header"><h2>APERTURA Y CIERRE DE MI CAJA</h2></header>
                <div class="cash-content">
                    <h3>1. APERTURA DE TURNO</h3>
                    <label class="form-row"><span>Cajero:</span><input type="text" value="${escapeHTML(cashierName)}" readonly></label>
                    <label class="form-row"><span>Fecha:</span><input type="text" value="${escapeHTML(cajaAbierta ? cajaAbierta.openedAt : nowFormatted())}" readonly></label>
                    <label class="form-row"><span>Monto inicial base:</span><input id="cash-base-input" class="money-input" type="number" min="0" step="1" placeholder="$ 0" ${cajaAbierta ? "disabled" : ""}></label>
                    <button id="btn-open-cash" class="action-button" type="button" data-arcade-sound="coinInsert" ${cajaAbierta ? "disabled" : ""}>
                        ${cajaAbierta ? `CAJA #${cajaAbierta.id} ABIERTA` : "ABRIR CAJA"}
                    </button>

                    <h3>2. CIERRE DE TURNO ACTUAL</h3>
                    <div class="cash-totals">
                        <span>Base inicial</span><strong>${money(cajaAbierta?.base || 0)}</strong>
                        <span>Ventas efectivo</span><strong>${money(cajaAbierta?.cashSales || 0)}</strong>
                        <span>Ventas tarjeta</span><strong>${money(cajaAbierta?.cardSales || 0)}</strong>
                        <span>Ventas transferencia</span><strong>${money(cajaAbierta?.transferSales || 0)}</strong>
                        <span>Total esperado</span><strong id="cash-expected-val" data-expected="${cajaAbierta?.expectedTotal || 0}">${money(cajaAbierta?.expectedTotal || 0)}</strong>
                        <span>Efectivo contado</span><input id="cash-counted-input" class="compact-input" type="number" min="0" step="1" placeholder="$ 0" ${!cajaAbierta ? "disabled" : ""}>
                        <span>Diferencia</span><strong id="cash-diff-val">$ 0</strong>
                    </div>
                    <button id="btn-close-cash" class="action-button danger" type="button" data-id="${cajaAbierta?.id || ""}" data-arcade-sound="registerClose" ${!cajaAbierta ? "disabled" : ""}>
                        CERRAR TURNO
                    </button>
                </div>
            </section>
        `;
    }

    function posMarkup() {
        const cajaAbierta = data.cashRegisters.find(c => c.status === "Abierta");
        const disponibles = data.products.filter(p => {
            if (Number(p.stock) <= 0) return false;
            if (selectedPlatforms.size === 0) return true;
            return selectedPlatforms.has(String(p.platform).toUpperCase());
        });

        const datalistProductos = disponibles.map(p =>
            `<option value="${escapeHTML(p.sku)}">${escapeHTML(p.name)} — ${money(p.price)} (Stock: ${p.stock})</option>`
        ).join("");

        const datalistClientes = data.clients.map(c =>
            `<option value="${escapeHTML(c.document)}">${escapeHTML(c.name)}</option>`
        ).join("");

        const clienteSeleccionado = buscarClientePorEntrada(selectedClientDoc);
        const textoCliente = !selectedClientDoc.trim()
            ? "Cliente: Cliente General"
            : clienteSeleccionado
                ? `Cliente: ${escapeHTML(clienteSeleccionado.name)} (${escapeHTML(clienteSeleccionado.document)})`
                : "Cliente no encontrado (regístralo primero o deja vacío para Cliente General)";

        const cartRows = cart.length
            ? cart.map(item => `
                <tr>
                    <td>${escapeHTML(item.sku)}</td>
                    <td>${escapeHTML(item.name)}</td>
                    <td>
                        <button type="button" class="action-button small ghost" data-cart-dec="${item.id}">-</button>
                        <span style="margin:0 8px;">${item.quantity}</span>
                        <button type="button" class="action-button small" data-cart-inc="${item.id}">+</button>
                    </td>
                    <td>${money(item.price * item.quantity)}</td>
                </tr>
            `).join("")
            : `<tr><td colspan="4" class="empty-row">El carrito está vacío</td></tr>`;

        const subtotal = cart.reduce((sum, item) => sum + (item.price * item.quantity), 0);
        const platforms = ["PS", "Xbox", "Nintendo", "PC"];

        return `
            <section class="cash-section">
                <header class="section-header"><h2>PUNTO DE VENTA — ${cajaAbierta ? "CAJA ACTIVA" : "SIN CAJA ABIERTA"}</h2></header>
                <div class="pos-content">
                    <div class="form-row" style="margin-bottom:10px;gap:14px;flex-wrap:wrap;">
                        <span>Filtrar:</span>
                        ${platforms.map(plat => `
                            <label style="display:inline-flex;align-items:center;gap:6px;cursor:pointer;">
                                <input type="checkbox" data-platform-filter="${plat.toUpperCase()}" ${selectedPlatforms.has(plat.toUpperCase()) ? "checked" : ""}> ${plat}
                            </label>
                        `).join("")}
                    </div>

                    <div class="search-row">
                        <input id="pos-search-input" type="search" list="pos-products-list" placeholder="Buscar SKU / nombre...">
                        <datalist id="pos-products-list">${datalistProductos}</datalist>
                        <button id="btn-pos-add" class="action-button small" type="button" data-arcade-sound="productAdd">+</button>
                    </div>

                    <label class="customer-row">
                        <span>Cliente:</span>
                        <input id="pos-client-doc" type="text" list="pos-clients-list" value="${escapeHTML(selectedClientDoc)}" placeholder="Documento del cliente">
                        <datalist id="pos-clients-list">${datalistClientes}</datalist>
                        <button id="btn-pos-new-client" type="button" data-arcade-sound="customerLookup">Nuevo</button>
                    </label>
                    <small id="pos-client-label" style="display:block;margin:-4px 0 10px;opacity:0.85;">${textoCliente}</small>

                    <h3>CARRITO DE COMPRA</h3>
                    <div class="table-wrap">
                        <table>
                            <thead><tr><th>SKU</th><th>Producto</th><th>Cant.</th><th>Subtotal</th></tr></thead>
                            <tbody>${cartRows}</tbody>
                        </table>
                    </div>

                    <div class="pos-footer">
                        <fieldset>
                            <legend>Pago</legend>
                            <label><input type="radio" name="payment" value="EFECTIVO" checked> Efectivo</label>
                            <label><input type="radio" name="payment" value="TARJETA"> Tarjeta</label>
                            <label><input type="radio" name="payment" value="TRANSFERENCIA"> Transf.</label>
                        </fieldset>
                        <div class="totals-preview"><span>Subtotal:</span><strong>${money(subtotal)}</strong><span>IVA:</span><strong>$ 0</strong><span>TOTAL:</span><strong>${money(subtotal)}</strong></div>
                    </div>
                    <div class="pos-actions">
                        <button id="btn-pos-cancel" class="action-button ghost" type="button" data-arcade-sound="cancelAction">CANCELAR</button>
                        <button id="btn-pos-confirm" class="action-button" type="button" data-arcade-sound="purchaseConfirm">CONFIRMAR Y FACTURAR</button>
                    </div>
                </div>
            </section>
        `;
    }

    function facturasMarkup() {
        const rows = data.invoices.length
            ? data.invoices.slice().reverse().map(inv => `
                <tr>
                    <td>${escapeHTML(inv.id)}</td>
                    <td>${escapeHTML(inv.dateTime)}</td>
                    <td>${escapeHTML(inv.clientName)}</td>
                    <td>${money(inv.total)}</td>
                    <td>${escapeHTML(inv.payment)}</td>
                    <td>
                        <button type="button" class="action-button small" data-open-invoice="${escapeHTML(inv.id)}" data-arcade-sound="invoicePrint">
                            COMPROBANTE
                        </button>
                    </td>
                </tr>
            `).join("")
            : `<tr><td colspan="6" class="empty-row">Sin facturas emitidas en este turno</td></tr>`;

        return `
            <section class="cash-section">
                <header class="section-header" style="display:flex;justify-content:space-between;align-items:center;gap:12px;flex-wrap:wrap;">
                    <h2>HISTORIAL DE FACTURAS DEL TURNO</h2>
                    <button id="btn-open-facturacion-page" class="action-button" type="button" data-arcade-sound="invoicePrint">
                        ABRIR FACTURACIÓN / IMPRIMIR
                    </button>
                </header>
                <div class="table-wrap">
                    <table>
                        <thead><tr><th>Factura</th><th>Fecha</th><th>Cliente</th><th>Total</th><th>Pago</th><th>Acción</th></tr></thead>
                        <tbody>${rows}</tbody>
                    </table>
                </div>
            </section>
        `;
    }

    function clientesMarkup() {
        const filtrados = data.clients.filter(c => {
            if (!clientSearchTerm) return true;
            const q = clientSearchTerm.toLowerCase();
            return (
                String(c.document).toLowerCase().includes(q) ||
                String(c.name).toLowerCase().includes(q) ||
                String(c.phone || "").toLowerCase().includes(q)
            );
        });

        const rows = filtrados.length
            ? filtrados.map(c => `
                <tr>
                    <td>${escapeHTML(c.document)}</td>
                    <td>${escapeHTML(c.name)}</td>
                    <td>${escapeHTML(c.phone)}</td>
                    <td>${escapeHTML(c.email)}</td>
                </tr>
            `).join("")
            : `<tr><td colspan="4" class="empty-row">Sin clientes registrados</td></tr>`;

        return `
            <section class="cash-section">
                <header class="section-header"><h2>REGISTRO Y CONSULTA DE CLIENTES</h2></header>
                <div class="client-content">
                    <h3>REGISTRAR / ACTUALIZAR CLIENTE</h3>
                    <form id="cajero-client-form" class="client-form">
                        <label><span>Documento (único):</span><input type="text" name="documento" required></label>
                        <label><span>Nombre:</span><input type="text" name="nombre" required></label>
                        <label><span>Teléfono:</span><input type="tel" name="telefono"></label>
                        <label><span>Email:</span><input type="email" name="email"></label>
                        <label class="full-row"><span>Dirección:</span><input type="text" name="direccion"></label>
                    </form>
                    <div class="form-actions">
                        <button id="btn-client-clear" class="action-button ghost" type="button" data-arcade-sound="clearForm">Limpiar</button>
                        <button id="btn-client-save" class="action-button" type="button" data-arcade-sound="saveClient">Guardar cliente</button>
                    </div>

                    <div class="search-row" style="margin:14px 0;">
                        <input id="client-search-input" type="search" value="${escapeHTML(clientSearchTerm)}" placeholder="Buscar cliente...">
                    </div>

                    <div class="table-wrap">
                        <table>
                            <thead><tr><th>Documento</th><th>Nombre</th><th>Teléfono</th><th>Correo</th></tr></thead>
                            <tbody>${rows}</tbody>
                        </table>
                    </div>
                </div>
            </section>
        `;
    }

    const sectionMarkup = {
        "Dashboard": dashboardMarkup,
        "Caja": cajaMarkup,
        "Punto Venta": posMarkup,
        "Facturas": facturasMarkup,
        "Clientes": clientesMarkup
    };

    function showSection(section, instant = false) {
        if (!sectionMarkup[section]) return;

        sectionTitle.textContent = section === "Dashboard"
            ? "DASHBOARD DE TURNO - CAJERO"
            : `${section.toUpperCase()} - CAJERO`;

        if (instant) {
            mainPanel.innerHTML = sectionMarkup[section]();
            return;
        }

        mainPanel.classList.add("panel-leave");
        window.setTimeout(() => {
            mainPanel.innerHTML = sectionMarkup[section]();
            mainPanel.classList.remove("panel-leave");
            mainPanel.classList.add("panel-enter");
            window.setTimeout(() => mainPanel.classList.remove("panel-enter"), 480);
        }, 160);
    }

    function activarNavItem(section) {
        navItems.forEach((nav) => {
            const isTarget = nav.dataset.section === section;
            nav.classList.toggle("active", isTarget);
            if (isTarget) {
                nav.setAttribute("aria-current", "page");
            } else {
                nav.removeAttribute("aria-current");
            }
        });
    }

    navItems.forEach((item) => {
        item.addEventListener("click", () => {
            if (item.classList.contains("active")) return;
            const section = item.dataset.section;

            playArcade(navigationSounds[section]);
            activarNavItem(section);
            showSection(section);
        });
    });

    // 4. Interacciones con la base de datos
    function agregarProductoAlCarrito() {
        const input = document.getElementById("pos-search-input");
        if (!input) return;

        const termino = input.value.trim().toLowerCase();
        if (!termino) {
            toast("Escribe o selecciona un SKU o nombre.", "warning");
            return;
        }

        const producto = data.products.find(p =>
            p.sku.toLowerCase() === termino ||
            p.name.toLowerCase() === termino ||
            p.sku.toLowerCase().includes(termino) ||
            p.name.toLowerCase().includes(termino)
        );

        if (!producto) {
            toast("Producto no encontrado en el catálogo.", "error");
            return;
        }

        if (Number(producto.stock) <= 0) {
            toast(`Sin stock disponible para ${producto.name}.`, "error");
            return;
        }

        const enCarrito = cart.find(item => item.id === producto.id);
        if (enCarrito) {
            if (enCarrito.quantity + 1 > Number(producto.stock)) {
                toast(`Stock máximo disponible: ${producto.stock}.`, "warning");
                return;
            }
            enCarrito.quantity += 1;
        } else {
            cart.push({
                id: producto.id,
                sku: producto.sku,
                name: producto.name,
                price: Number(producto.price),
                quantity: 1
            });
        }

        input.value = "";
        showSection("Punto Venta", true);
    }

    mainPanel.addEventListener("change", (event) => {
        if (event.target.dataset.platformFilter) {
            const plat = event.target.dataset.platformFilter;
            if (event.target.checked) {
                selectedPlatforms.add(plat);
            } else {
                selectedPlatforms.delete(plat);
            }
            showSection("Punto Venta", true);
        }
    });

    mainPanel.addEventListener("input", (event) => {
        if (event.target.id === "cash-counted-input") {
            const expectedEl = document.getElementById("cash-expected-val");
            const diffEl = document.getElementById("cash-diff-val");
            if (expectedEl && diffEl) {
                const esperado = Number(expectedEl.dataset.expected || 0);
                const contado = Number(event.target.value || 0);
                diffEl.textContent = money(contado - esperado);
            }
        }

        if (event.target.id === "pos-client-doc") {
            selectedClientDoc = event.target.value;
            const label = document.getElementById("pos-client-label");
            if (!label) return;

            const doc = selectedClientDoc.trim();
            if (!doc) {
                label.textContent = "Cliente: Cliente General";
                return;
            }

            const cliente = buscarClientePorEntrada(doc);
            label.textContent = cliente
                ? `Cliente: ${cliente.name} (${cliente.document})`
                : "Cliente no encontrado (regístralo primero o deja vacío para Cliente General)";
        }

        if (event.target.id === "client-search-input") {
            clientSearchTerm = event.target.value;
            showSection("Clientes", true);
            const input = document.getElementById("client-search-input");
            if (input) {
                input.focus();
                input.setSelectionRange(input.value.length, input.value.length);
            }
        }
    });

    mainPanel.addEventListener("keydown", (event) => {
        if (event.key === "Enter" && event.target.id === "pos-search-input") {
            event.preventDefault();
            playArcade("productAdd");
            agregarProductoAlCarrito();
        }
    });

    mainPanel.addEventListener("click", async (event) => {
        const button = event.target.closest("button[data-arcade-sound]");
        if (button && !button.disabled) {
            playArcade(button.dataset.arcadeSound);
        }

        // Abrir pantalla de Facturación (misma ruta que COMPROBANTE)
        if (event.target.closest("#btn-open-facturacion-page")) {
            window.location.href = "/html/cajero/facturas.html";
            return;
        }

        // Abrir comprobante de una factura específica
        const btnComprobante = event.target.closest("[data-open-invoice]");
        if (btnComprobante) {
            const num = encodeURIComponent(btnComprobante.dataset.openInvoice.trim());
            window.location.href = `/html/cajero/facturas.html?factura=${num}`;
            return;
        }

        // Abrir caja
        if (event.target.id === "btn-open-cash") {
            const base = Number(document.getElementById("cash-base-input")?.value || 0);
            if (base < 0) {
                toast("El monto inicial no puede ser negativo.", "error");
                return;
            }
            try {
                const res = await fetch("/api/cajas/abrir", {
                    method: "POST",
                    headers: { "Content-Type": "application/json" },
                    credentials: "same-origin",
                    body: JSON.stringify({ base })
                });
                const result = await res.json();
                if (!res.ok || !result.success) {
                    toast(result.message || "No se pudo abrir la caja.", "error");
                    return;
                }
                toast(result.message || "Caja abierta correctamente.");
                await cargarTodoDesdeOracle();
                showSection("Caja", true);
            } catch {
                toast("Error de conexión.", "error");
            }
        }

        // Cerrar caja
        else if (event.target.id === "btn-close-cash") {
            const idCaja = event.target.dataset.id;
            if (!idCaja || !confirm("¿Confirmas el cierre del turno de caja?")) return;

            const countedInput = document.getElementById("cash-counted-input");
            const countedCash = countedInput?.value !== "" ? Number(countedInput.value) : null;

            try {
                const res = await fetch(`/api/cajas/${idCaja}/cerrar`, {
                    method: "PATCH",
                    headers: { "Content-Type": "application/json" },
                    credentials: "same-origin",
                    body: JSON.stringify({ countedCash })
                });
                const result = await res.json();
                if (!res.ok || !result.success) {
                    toast(result.message || "No se pudo cerrar la caja.", "error");
                    return;
                }
                toast(result.message || "Turno cerrado.");
                await cargarTodoDesdeOracle();
                showSection("Caja", true);
            } catch {
                toast("Error de conexión.", "error");
            }
        }

        // Carrito POS
        else if (event.target.id === "btn-pos-add") {
            agregarProductoAlCarrito();
        }

        else if (event.target.dataset.cartInc) {
            const id = Number(event.target.dataset.cartInc);
            const item = cart.find(i => i.id === id);
            const prod = data.products.find(p => p.id === id);
            if (item && prod && item.quantity < Number(prod.stock)) {
                item.quantity += 1;
                showSection("Punto Venta", true);
            } else {
                toast("No hay más unidades disponibles.", "warning");
            }
        }

        else if (event.target.dataset.cartDec) {
            const id = Number(event.target.dataset.cartDec);
            const idx = cart.findIndex(i => i.id === id);
            if (idx !== -1) {
                if (cart[idx].quantity > 1) {
                    cart[idx].quantity -= 1;
                } else {
                    cart.splice(idx, 1);
                }
                showSection("Punto Venta", true);
            }
        }

        else if (event.target.id === "btn-pos-new-client") {
            activarNavItem("Clientes");
            showSection("Clientes");
        }

        else if (event.target.id === "btn-pos-cancel") {
            cart = [];
            selectedClientDoc = "";
            showSection("Punto Venta", true);
            toast("Carrito vaciado.", "warning");
        }

        else if (event.target.id === "btn-pos-confirm") {
            if (!cart.length) {
                toast("Agrega al menos un producto al carrito.", "warning");
                return;
            }

            const docInput = (document.getElementById("pos-client-doc")?.value || selectedClientDoc).trim();
            const cliente = docInput ? buscarClientePorEntrada(docInput) : null;

            if (docInput && !cliente) {
                toast("El documento ingresado no está registrado. Regístralo primero o deja el campo vacío para Cliente General.", "warning");
                return;
            }

            const pagoRadio = document.querySelector('input[name="payment"]:checked');
            const payment = pagoRadio ? pagoRadio.value : "EFECTIVO";

            try {
                const res = await fetch("/api/ventas", {
                    method: "POST",
                    headers: { "Content-Type": "application/json" },
                    credentials: "same-origin",
                    body: JSON.stringify({
                        items: cart.map(item => ({
                            productId: item.id,
                            quantity: item.quantity
                        })),
                        clientId: cliente ? Number(cliente.id) : null,
                        payment
                    })
                });
                const result = await res.json();

                if (!res.ok || !result.success) {
                    toast(result.message || "No se pudo registrar la venta.", "error");
                    return;
                }

                cart = [];
                selectedClientDoc = "";
                toast(result.message || "Venta facturada correctamente.");
                await cargarTodoDesdeOracle();
                showSection("Punto Venta", true);
            } catch {
                toast("Error de conexión.", "error");
            }
        }

        // Clientes
        else if (event.target.id === "btn-client-clear") {
            const form = document.getElementById("cajero-client-form");
            if (form) form.reset();
        }

        else if (event.target.id === "btn-client-save") {
            const form = document.getElementById("cajero-client-form");
            if (!form) return;

            const fd = new FormData(form);
            const payload = {
                document: String(fd.get("documento") || "").trim(),
                name: String(fd.get("nombre") || "").trim(),
                phone: String(fd.get("telefono") || "").trim(),
                email: String(fd.get("email") || "").trim(),
                address: String(fd.get("direccion") || "").trim()
            };

            if (!payload.document || !payload.name) {
                toast("Documento y nombre son obligatorios.", "error");
                return;
            }

            try {
                const res = await fetch("/api/clientes", {
                    method: "POST",
                    headers: { "Content-Type": "application/json" },
                    credentials: "same-origin",
                    body: JSON.stringify(payload)
                });
                const result = await res.json();

                if (!res.ok || !result.success) {
                    toast(result.message || "No se pudo guardar el cliente.", "error");
                    return;
                }

                toast(result.message || "Cliente guardado.");
                await cargarTodoDesdeOracle();
                showSection("Clientes", true);
            } catch {
                toast("Error de conexión.", "error");
            }
        }
    });

    // 5. Cerrar sesión
    const logoutButton = document.getElementById("logout-button");
    if (logoutButton) {
        logoutButton.addEventListener("click", async () => {
            logoutButton.disabled = true;
            playArcade("cashierGameOver");
            try {
                await fetch("/api/logout", {
                    method: "POST",
                    credentials: "same-origin"
                });
            } catch (error) {
                console.error("Error al cerrar sesión:", error);
            }
            window.setTimeout(() => {
                window.location.replace("/html/login.html");
            }, 900);
        });
    }

    // 6. Animación del HUD de combate
    const leftHealthBar = document.getElementById("left-health");
    const rightHealthBar = document.getElementById("right-health");
    const fightTimer = document.getElementById("fight-timer");
    const arena = document.querySelector(".arena-fighters");

    if (leftHealthBar && rightHealthBar && fightTimer && arena) {
        let leftHealth = 100;
        let rightHealth = 100;
        let remainingFightTime = 99;
        let nextAttacker = "left";
        let attackCount = 0;

        window.setInterval(() => {
            remainingFightTime -= 1;
            fightTimer.textContent = String(Math.max(remainingFightTime, 0)).padStart(2, "0");

            if (remainingFightTime <= 0 || leftHealth <= 0 || rightHealth <= 0) {
                leftHealth = 100;
                rightHealth = 100;
                remainingFightTime = 99;
                leftHealthBar.style.width = "100%";
                rightHealthBar.style.width = "100%";
                fightTimer.textContent = "99";
                return;
            }

            attackCount += 1;
            if (attackCount % 4 !== 0) return;

            if (nextAttacker === "left") {
                rightHealth = Math.max(0, rightHealth - 12);
                rightHealthBar.style.width = `${rightHealth}%`;
                nextAttacker = "right";
            } else {
                leftHealth = Math.max(0, leftHealth - 12);
                leftHealthBar.style.width = `${leftHealth}%`;
                nextAttacker = "left";
            }
        }, 1000);
    }

    await cargarTodoDesdeOracle();
    showSection("Dashboard", true);
})();