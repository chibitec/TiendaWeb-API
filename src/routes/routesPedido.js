
// Llamar al Router de express
const { Router } = require('express');

// Controlador de pedidos y los dos guardias
const control = require('../Controllers/ControllerPedido.js');
const verificarToken = require('../middlewares/verificarToken.js');
const soloAdmin = require('../middlewares/soloAdmin.js');

// Crear el Router
const routesPedido = Router();

// Ruta LIBRE: es lo que abre el celular al escanear el QR
routesPedido.get('/verificar/:codigo', control.verificarQR);

// Solo admin: entregar con el QR, ver todos y cambiar estado
routesPedido.patch('/verificar/:codigo/entregar', verificarToken, soloAdmin, control.entregarPedido);
routesPedido.get('/admin/todos', verificarToken, soloAdmin, control.listarMisPedidos);
routesPedido.patch('/:id/estado', verificarToken, soloAdmin, control.cambiarEstado);

// Cliente con sesión: sus pedidos y el QR de cada uno
routesPedido.post('/', verificarToken, control.crearPedido);
routesPedido.get('/', verificarToken, control.listarMisPedidos);
routesPedido.get('/:id/qr', verificarToken, control.generarQR);
routesPedido.get('/:id', verificarToken, control.obtenerPedido);

module.exports = routesPedido;
