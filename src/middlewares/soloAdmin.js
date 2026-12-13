// Segundo guardia: va DESPUÉS de verificarToken
// verificarToken dice QUIÉN eres; soloAdmin revisa QUÉ puedes hacer
function soloAdmin(req, res, next) {
    if (req.usuario?.rol !== 'admin') {
        return res.status(403).json({ error: 'Solo un administrador puede hacer esto' });
    }
    next();
}

module.exports = soloAdmin;