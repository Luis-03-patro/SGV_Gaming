(async function iniciarFacturacion() {
    "use strict";

    // 1. Verificar sesión
    let sesionActual = null;
    try {
        const res = await fetch("/api/session", { credentials: "same-origin" });
        if (!res.ok) {
            window.location.replace("../login.html");
            return;
        }
        sesionActual = await res.json();
        if (!sesionActual.authenticated) {
            window.location.replace("../login.html");
            return;
        }
    } catch {
        window.location.replace("../login.html");
        return;
    }

    // 2. Referencias del DOM
    const invoiceSearchForm = document.getElementById("invoice-search-form");
    const invoiceQuery = document.getElementById("invoice-query");
    const invoiceStatus = document.getElementById("invoice-status");
    const backToDashboard = document.getElementById("back-to-dashboard");
    const printInvoiceButton = document.getElementById("print-invoice");
    const logoutButton = document.getElementById("logout-button");

    const historyTbody = document.querySelector(".history-panel tbody") || document.querySelectorAll("table tbody")[0];
    const receiptTbody = document.querySelector(".receipt-card tbody") || document.querySelectorAll("table tbody")[1];

    let facturas = [];

    function playArcade(soundName) {
        if (window.SGVArcadeAudio && typeof window.SGVArcadeAudio.play === "function") {
            window.SGVArcadeAudio.play(soundName);
        }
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

    const sgvInvoiceVisuals = {
        toast(message, type = "success") {
            let region = document.querySelector(".sgv-toast-region");
            if (!region) {
                region = document.createElement("div");
                region.className = "sgv-toast-region";
                region.setAttribute("aria-live", "polite");
                region.setAttribute("aria-atomic", "false");
                document.body.appendChild(region);
            }

            const toast = document.createElement("div");
            toast.className = `sgv-toast ${type}`;
            toast.textContent = message;
            region.appendChild(toast);
            window.setTimeout(() => {
                toast.classList.add("leaving");
                window.setTimeout(() => toast.remove(), 220);
            }, 2800);
        },
        enhance() {
            document.querySelectorAll(
                ".history-panel, .receipt-card, tbody tr"
            ).forEach((element) => element.classList.add("sgv-reveal"));
        }
    };

    // 3. Cargar facturas desde la base de datos
    async function cargarFacturasOracle() {
        try {
            const res = await fetch("/api/facturas", { credentials: "same-origin" });
            const data = await res.json();
            if (res.ok && data.success) {
                facturas = data.facturas || [];
            }
        } catch (error) {
            console.error("Error cargando facturas:", error);
            sgvInvoiceVisuals.toast("Error cargando facturas.", "error");
        }
    }

    // 4. Rellenar cada fila exacta del comprobante sin desplazar campos
    function setReceiptValue(labelPrefix, value) {
        const card = document.querySelector(".receipt-card");
        if (!card) return;

        const candidates = card.querySelectorAll("div, tr, p, li");
        for (const row of candidates) {
            const children = Array.from(row.children);
            if (children.length === 2 && children[0].children.length === 0 && children[1].children.length === 0) {
                const labelText = children[0].textContent.trim().toLowerCase();
                if (labelText.startsWith(labelPrefix.toLowerCase())) {
                    children[1].textContent = value;
                    return;
                }
            }
        }
    }

    function mostrarComprobante(factura) {
        if (!factura) return;

        setReceiptValue("Factura N.", factura.id);
        setReceiptValue("Fecha", factura.dateTime || factura.date);
        setReceiptValue("Cajero", factura.cashierName || sesionActual.name || sesionActual.username || "-");
        setReceiptValue("Cliente", factura.clientName || "Cliente General");
        setReceiptValue("Documento", factura.clientDocument || "0000000000");
        setReceiptValue("Subtotal", money(factura.subtotal ?? factura.total));
        setReceiptValue("Impuestos", money(factura.taxes ?? 0));
        setReceiptValue("TOTAL A PAGAR", money(factura.total));
        setReceiptValue("Método de pago", factura.payment || "-");

        if (receiptTbody) {
            const items = factura.items && factura.items.length
                ? factura.items
                : [{
                    quantity: factura.quantity || 1,
                    name: factura.productName || "Producto",
                    subtotal: factura.total
                }];

            receiptTbody.innerHTML = items.map(item => `
                <tr class="sgv-reveal" style="color:#1f1916;">
                    <td style="color:#1f1916;font-weight:700;">${item.quantity}</td>
                    <td style="color:#1f1916;font-weight:600;">${escapeHTML(item.name)}</td>
                    <td style="color:#1f1916;font-weight:700;">${money(item.subtotal)}</td>
                </tr>
            `).join("");
        }

        if (historyTbody) {
            historyTbody.querySelectorAll("tr").forEach(tr => {
                tr.classList.toggle("active", tr.dataset.facturaId === String(factura.id).trim());
            });
        }

        if (printInvoiceButton) {
            printInvoiceButton.disabled = false;
        }
    }

    // 5. Renderizar tabla del historial izquierdo
    function renderHistorial(filtro = "") {
        if (!historyTbody) return;

        const q = filtro.trim().toLowerCase();
        const filtradas = facturas.slice().reverse().filter(f =>
            !q ||
            String(f.id).toLowerCase().includes(q) ||
            String(f.clientName).toLowerCase().includes(q) ||
            String(f.clientDocument || "").toLowerCase().includes(q)
        );

        if (!filtradas.length) {
            historyTbody.innerHTML = `<tr><td colspan="5">Sin facturas para mostrar</td></tr>`;
            if (invoiceStatus) {
                invoiceStatus.textContent = q
                    ? `No se encontró ninguna factura para "${filtro.trim()}".`
                    : "Aún no hay facturas registradas.";
            }
            return;
        }

        if (invoiceStatus) {
            invoiceStatus.textContent = q
                ? `Se encontraron ${filtradas.length} factura(s) para "${filtro.trim()}".`
                : `Mostrando ${filtradas.length} factura(s) registrada(s) en Oracle.`;
        }

        historyTbody.innerHTML = filtradas.map(f => `
            <tr data-factura-id="${escapeHTML(String(f.id).trim())}" class="sgv-reveal" style="cursor:pointer;">
                <td>${escapeHTML(f.id)}</td>
                <td>${escapeHTML(f.dateTime || f.date)}</td>
                <td>${escapeHTML(f.clientName)}</td>
                <td>${money(f.total)}</td>
                <td>${escapeHTML(f.status || "EMITIDA")}</td>
            </tr>
        `).join("");
    }

    // 6. Eventos
    if (historyTbody) {
        historyTbody.addEventListener("click", (event) => {
            const row = event.target.closest("tr[data-factura-id]");
            if (!row) return;
            const idBuscado = row.dataset.facturaId.trim();
            const factura = facturas.find(f => String(f.id).trim() === idBuscado);
            if (factura) {
                playArcade("invoiceSearch");
                mostrarComprobante(factura);
            }
        });
    }

    if (invoiceSearchForm && invoiceQuery) {
        invoiceSearchForm.addEventListener("submit", (event) => {
            event.preventDefault();
            playArcade("invoiceSearch");
            const query = invoiceQuery.value.trim();
            renderHistorial(query);
            sgvInvoiceVisuals.toast(
                query ? "Consulta completada." : "Mostrando todas las facturas.",
                query ? "success" : "warning"
            );
        });

        invoiceQuery.addEventListener("input", () => {
            renderHistorial(invoiceQuery.value);
        });
    }

    if (backToDashboard) {
        backToDashboard.addEventListener("click", (event) => {
            event.preventDefault();
            if (backToDashboard.dataset.navigating === "true") return;
            backToDashboard.dataset.navigating = "true";
            playArcade("dashboardSelect");
            window.setTimeout(() => {
                window.location.href = sesionActual.role === "admin"
                    ? "../admin/dashboard.html"
                    : "dashboard.html";
            }, 170);
        });
    }

    if (printInvoiceButton) {
        printInvoiceButton.disabled = true;
        printInvoiceButton.addEventListener("click", () => {
            if (printInvoiceButton.disabled) return;
            playArcade("invoicePrint");
            printInvoiceButton.classList.remove("sgv-action-feedback", "success");
            void printInvoiceButton.offsetWidth;
            printInvoiceButton.classList.add("sgv-action-feedback", "success");
            window.setTimeout(() => printInvoiceButton.classList.remove("sgv-action-feedback", "success"), 560);
            sgvInvoiceVisuals.toast("Preparando el comprobante.", "success");
            window.setTimeout(() => window.print(), 460);
        });
    }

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
                console.error("Error cerrando sesión:", error);
            }
            window.setTimeout(() => {
                window.location.replace("../login.html");
            }, 1000);
        });
    }

    // 7. Inicializar y seleccionar factura exacta de la URL
    sgvInvoiceVisuals.enhance();
    await cargarFacturasOracle();
    renderHistorial();

    const params = new URLSearchParams(window.location.search);
    const paramFactura = (params.get("factura") || "").trim();
    if (paramFactura) {
        const encontrada = facturas.find(f => String(f.id).trim().toLowerCase() === paramFactura.toLowerCase());
        if (encontrada) {
            mostrarComprobante(encontrada);
        }
    } else if (facturas.length > 0) {
        mostrarComprobante(facturas[facturas.length - 1]);
    }
})();