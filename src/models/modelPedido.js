// Importar la conexión a la base de datos
const pool = require('../configdb/db.js');

// Crea cabecera y detalle como una sola operación. El precio se lee de
// productos dentro de la transacción; el cliente_id proviene del token.
async function crearPedidoCompleto(cliente_id, items) {
    const conexion = await pool.connect();
    try {
        await conexion.query('BEGIN');
        const cabecera = await conexion.query(
            `INSERT INTO pedidos (cliente_id)
             VALUES ($1)
             RETURNING id`, [cliente_id]);
        const pedido_id = cabecera.rows[0].id;

        for (const item of items) {
            const detalle = await conexion.query(
                `INSERT INTO detalle_pedido
                     (pedido_id, producto_id, cantidad, precio_unitario, subtotal)
                 SELECT $1, id, $3::int, precio, precio * $3::int
                 FROM productos
                 WHERE id = $2 AND activo = true
                 RETURNING producto_id`,
                [pedido_id, item.producto_id, item.cantidad]);
            if (detalle.rowCount === 0) {
                throw new Error(`El producto ${item.producto_id} no existe o está inactivo`);
            }
        }

        const final = await conexion.query(
            `UPDATE pedidos
             SET total = (SELECT COALESCE(SUM(subtotal), 0)
                          FROM detalle_pedido WHERE pedido_id = $1)
             WHERE id = $1
             RETURNING id, cliente_id, fecha, estado, total`, [pedido_id]);
        const lineas = await conexion.query(
            `SELECT d.producto_id, p.nombre AS producto,
                    d.cantidad, d.precio_unitario, d.subtotal
             FROM detalle_pedido d
             JOIN productos p ON p.id = d.producto_id
             WHERE d.pedido_id = $1
             ORDER BY d.id`, [pedido_id]);

        await conexion.query('COMMIT');
        return { ...final.rows[0], detalle: lineas.rows };
    } catch (error) {
        await conexion.query('ROLLBACK');
        throw error;
    } finally {
        conexion.release();
    }
}

// 1. Cabecera: el pedido nace vacío y es de UN cliente
async function crearPedido(cliente_id){
    const r = await pool.query(
        `INSERT INTO pedidos (cliente_id)
         VALUES ($1)
         RETURNING id, cliente_id, fecha, estado, total`, [cliente_id]);
    return r.rows[0];
}

// 2. Detalle: el precio se COPIA de productos, nunca del body
async function agregarDetalle(pedido_id, producto_id, cantidad){
    const r = await pool.query(
        `INSERT INTO detalle_pedido
             (pedido_id, producto_id, cantidad, precio_unitario, subtotal)
         SELECT $1, id, $3::int, precio, precio * $3::int
         FROM productos
         WHERE id = $2 AND activo = true
         RETURNING producto_id, cantidad, precio_unitario, subtotal`,
        [pedido_id, producto_id, cantidad]);
    return r.rows[0];
}

// 3. El total es la suma de los subtotales
async function actualizarTotal(pedido_id){
    const r = await pool.query(
        `UPDATE pedidos
         SET total = (SELECT COALESCE(SUM(subtotal), 0)
                      FROM detalle_pedido WHERE pedido_id = $1)
         WHERE id = $1
         RETURNING id, cliente_id, fecha, estado, total`, [pedido_id]);
    return r.rows[0];
}

// Mis pedidos: solo los del cliente del token
async function listarPedidosDeCliente(cliente_id){
    const r = await pool.query(
        `SELECT id, fecha, estado, total
         FROM pedidos
         WHERE cliente_id = $1
         ORDER BY id DESC`, [cliente_id]);
    return r.rows;
}

async function listarTodosLosPedidos() {
    const r = await pool.query(
        `SELECT p.id, p.cliente_id, c.nombre AS cliente, p.fecha, p.estado,
                p.total, p.codigo, p.entregado_en
         FROM pedidos p
         JOIN clientes c ON c.id = p.cliente_id
         ORDER BY p.id DESC`);
    return r.rows;
}

async function cambiarEstado(id, estado) {
    const r = await pool.query(
        `UPDATE pedidos
         SET estado = $2,
             entregado_en = CASE
                 WHEN $2 = 'entregado' THEN COALESCE(entregado_en, NOW())
                 ELSE entregado_en
             END
         WHERE id = $1
         RETURNING id, cliente_id, fecha, estado, total, codigo, entregado_en`,
        [id, estado]);
    return r.rows[0];
}

// Un pedido: el id Y el dueño deben coincidir
async function obtenerPedido(id, cliente_id){
    const r = await pool.query(
        `SELECT id, cliente_id, fecha, estado, total, codigo
         FROM pedidos
         WHERE id = $1 AND cliente_id = $2`, [id, cliente_id]);
    return r.rows[0];
}

// Las líneas del pedido con el nombre del producto (JOIN)
async function obtenerDetalle(pedido_id){
    const r = await pool.query(
        `SELECT d.producto_id, p.nombre AS producto,
                d.cantidad, d.precio_unitario, d.subtotal
         FROM detalle_pedido d
         JOIN productos p ON p.id = d.producto_id
         WHERE d.pedido_id = $1
         ORDER BY d.id`, [pedido_id]);
    return r.rows;
}

// Lo que ve quien escanea el QR: se busca por el CÓDIGO, nunca por el id
async function obtenerPorCodigo(codigo) {
    const r = await pool.query(
        `SELECT p.id, p.fecha, p.estado, p.total, p.entregado_en,
                c.nombre AS cliente
         FROM pedidos p
         JOIN clientes c ON c.id = p.cliente_id
         WHERE p.codigo = $1`,
        [codigo]);
    return r.rows[0];
}

// Entregar: UNA sola consulta revisa el estado y lo cambia.
// Si dos personas escanean a la vez, solo una logra entregarlo.
async function entregarPorCodigo(codigo) {
    const r = await pool.query(
        `UPDATE pedidos
         SET estado = 'entregado', entregado_en = NOW()
         WHERE codigo = $1
           AND estado IN ('pendiente', 'pagado', 'enviado')
         RETURNING id, estado, total, entregado_en`,
        [codigo]);
    return r.rows[0];
}

module.exports = {
    crearPedidoCompleto,
    crearPedido,
    agregarDetalle,
    actualizarTotal,
    listarPedidosDeCliente,
    listarTodosLosPedidos,
    cambiarEstado,
    obtenerPedido,
    obtenerDetalle, 
    obtenerPorCodigo,
    entregarPorCodigo
};
