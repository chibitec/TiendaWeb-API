// Modelos de Pedido y Producto
const Pedido = require('../models/modelPedido.js');
const QRCode = require('qrcode');

const ESTADOS = ['pendiente', 'pagado', 'enviado', 'entregado', 'cancelado'];
const codigoValido = codigo => typeof codigo === 'string'
    && /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(codigo);

// Validaciones sencillas
const idValido = id => Number.isInteger(Number(id)) && Number(id) > 0;
const itemValido = it => it && idValido(it.producto_id)
    && Number.isInteger(Number(it.cantidad)) && Number(it.cantidad) > 0;

// POST /pedidos  ->  body: { items: [ { producto_id, cantidad } ] }
async function crearPedido(req, res) {
    const { items } = req.body ?? {};
    if (!Array.isArray(items) || items.length === 0 || !items.every(itemValido)) {
        return res.status(400).json({
            error: 'Envía items: [{ producto_id, cantidad }] con cantidades mayores a 0' });
    }
    try {
        // El dueño sale del TOKEN y el modelo calcula precios/totales desde PostgreSQL.
        const pedido = await Pedido.crearPedidoCompleto(req.usuario.id, items);
        res.status(201).json(pedido);
    } catch (error) {
        if (error.message?.startsWith('El producto ')) {
            return res.status(400).json({ error: error.message });
        }
        console.error(error);
        res.status(500).json({ error: 'Error interno del servidor' });
    }
}

// GET /pedidos  ->  solo los pedidos de quien inició sesión
async function listarMisPedidos(req, res) {
    try {
        const pedidos = req.usuario.rol === 'admin'
            ? await Pedido.listarTodosLosPedidos()
            : await Pedido.listarPedidosDeCliente(req.usuario.id);
        res.status(200).json(pedidos);
    } catch (error) {
        console.error(error);
        res.status(500).json({ error: 'Error interno del servidor' });
    }
}

// GET /pedidos/:id  ->  cabecera + detalle, si el pedido es mío
async function obtenerPedido(req, res) {
    const id = req.params.id;
    if (!idValido(id)) {
        return res.status(400).json({ error: 'ID inválido' });
    }
    try {
        const pedido = await Pedido.obtenerPedido(id, req.usuario.id);
        if (!pedido) {
            // No existe o es de otra persona: la respuesta es la misma
            return res.status(404).json({ error: 'Pedido no encontrado' });
        }
        const detalle = await Pedido.obtenerDetalle(id);
        res.status(200).json({ ...pedido, detalle });
    } catch (error) {
        console.error(error);
        res.status(500).json({ error: 'Error interno del servidor' });
    }
}

// GET /pedidos/:id/qr  ->  el dueño pide el QR de SU pedido
async function generarQR(req, res) {
    const id = req.params.id;
    if (!idValido(id)) {
        return res.status(400).json({ error: 'ID inválido' });
    }
    try {
        const pedido = await Pedido.obtenerPedido(id, req.usuario.id);
        if (!pedido) {
            return res.status(404).json({ error: 'Pedido no encontrado' });
        }
        // 1. Lo que va DENTRO del QR: una URL con el código único
        const base = process.env.APP_URL || `http://localhost:${process.env.PORT || 3000}`;
        const contenido = `${base}/pedidos/verificar/${pedido.codigo}`;

        // 2. Convertir ese texto en imagen
        const opciones = { errorCorrectionLevel: 'M', margin: 2, width: 300 };

        // ?formato=png -> la imagen directa (se ve en Postman)
        if (req.query.formato === 'png') {
            const imagen = await QRCode.toBuffer(contenido, opciones);
            return res.type('png').send(imagen);
        }
        // Por defecto -> JSON con la imagen en base64 (lista para <img src="..."> en Angular)
        const qr = await QRCode.toDataURL(contenido, opciones);
        res.status(200).json({ pedido_id: pedido.id, estado: pedido.estado, contenido, qr });
    } catch (error) {
        console.error(error);
        res.status(500).json({ error: 'Error interno del servidor' });
    }
}

// GET /pedidos/verificar/:codigo  ->  lo que abre el celular al escanear (ruta libre)
async function verificarQR(req, res) {
    const { codigo } = req.params;
    if (!codigoValido(codigo)) {
        return res.status(400).json({ error: 'Código QR inválido' });
    }
    try {
        const pedido = await Pedido.obtenerPorCodigo(codigo);
        if (!pedido) {
            return res.status(404).json({ error: 'Este QR no corresponde a ningún pedido' });
        }
        const detalle = await Pedido.obtenerDetalle(pedido.id);
        res.status(200).json({ ...pedido, detalle });
    } catch (error) {
        console.error(error);
        res.status(500).json({ error: 'Error interno del servidor' });
    }
}

// PATCH /pedidos/verificar/:codigo/entregar  ->  el admin escanea y entrega (una sola vez)
async function entregarPedido(req, res) {
    const { codigo } = req.params;
    if (!codigoValido(codigo)) {
        return res.status(400).json({ error: 'Código QR inválido' });
    }
    try {
        const entregado = await Pedido.entregarPorCodigo(codigo);
        if (entregado) {
            return res.status(200).json({ mensaje: 'Pedido entregado', pedido: entregado });
        }
        // No se actualizó: ¿no existe, o ya estaba entregado/cancelado?
        const pedido = await Pedido.obtenerPorCodigo(codigo);
        if (!pedido) {
            return res.status(404).json({ error: 'Este QR no corresponde a ningún pedido' });
        }
        res.status(409).json({ error: `No se puede entregar: el pedido está ${pedido.estado}` });
    } catch (error) {
        console.error(error);
        res.status(500).json({ error: 'Error interno del servidor' });
    }
}

// PATCH /pedidos/:id/estado  ->  body: { estado }  (solo admin)
async function cambiarEstado(req, res) {
    const id = req.params.id;
    const { estado } = req.body ?? {};
    if (!idValido(id)) {
        return res.status(400).json({ error: 'ID inválido' });
    }
    if (!ESTADOS.includes(estado)) {
        return res.status(400).json({ error: `Estado inválido. Usa: ${ESTADOS.join(', ')}` });
    }
    try {
        const pedido = await Pedido.cambiarEstado(id, estado);
        if (!pedido) {
            return res.status(404).json({ error: 'Pedido no encontrado' });
        }
        res.status(200).json(pedido);
    } catch (error) {
        console.error(error);
        res.status(500).json({ error: 'Error interno del servidor' });
    }
}

module.exports = { 
    crearPedido, 
    listarMisPedidos, 
    obtenerPedido, 
    generarQR, 
    verificarQR, 
    entregarPedido,
    cambiarEstado 
};
