-- Ejecutar sobre la base de datos de la tienda.
-- Crea las tablas si faltan y agrega las columnas usadas por QR a pedidos existentes.
CREATE TABLE IF NOT EXISTS pedidos (
    id SERIAL PRIMARY KEY,
    cliente_id INTEGER NOT NULL REFERENCES clientes(id),
    fecha TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    estado VARCHAR(20) NOT NULL DEFAULT 'pendiente',
    total NUMERIC(10, 2) NOT NULL DEFAULT 0
);

CREATE TABLE IF NOT EXISTS detalle_pedido (
    id SERIAL PRIMARY KEY,
    pedido_id INTEGER NOT NULL REFERENCES pedidos(id),
    producto_id INTEGER NOT NULL REFERENCES productos(id),
    cantidad INTEGER NOT NULL CHECK (cantidad > 0),
    precio_unitario NUMERIC(10, 2) NOT NULL,
    subtotal NUMERIC(10, 2) NOT NULL
);

ALTER TABLE pedidos ADD COLUMN IF NOT EXISTS codigo UUID DEFAULT gen_random_uuid();
UPDATE pedidos SET codigo = gen_random_uuid() WHERE codigo IS NULL;
ALTER TABLE pedidos ALTER COLUMN codigo SET NOT NULL;
ALTER TABLE pedidos ALTER COLUMN codigo SET DEFAULT gen_random_uuid();
CREATE UNIQUE INDEX IF NOT EXISTS pedidos_codigo_uidx ON pedidos(codigo);
ALTER TABLE pedidos ADD COLUMN IF NOT EXISTS fecha TIMESTAMP;
DO $$
BEGIN
    IF EXISTS (
        SELECT 1 FROM information_schema.columns
        WHERE table_schema = current_schema()
          AND table_name = 'pedidos'
          AND column_name = 'creado_en'
    ) THEN
        EXECUTE 'UPDATE pedidos SET fecha = creado_en WHERE fecha IS NULL AND creado_en IS NOT NULL';
    END IF;
END $$;
UPDATE pedidos SET fecha = CURRENT_TIMESTAMP WHERE fecha IS NULL;
ALTER TABLE pedidos ALTER COLUMN fecha SET DEFAULT CURRENT_TIMESTAMP;
ALTER TABLE pedidos ALTER COLUMN fecha SET NOT NULL;
ALTER TABLE pedidos ADD COLUMN IF NOT EXISTS estado VARCHAR(20) DEFAULT 'pendiente';
UPDATE pedidos SET estado = lower(estado) WHERE estado <> lower(estado);
ALTER TABLE pedidos ALTER COLUMN estado SET DEFAULT 'pendiente';
ALTER TABLE pedidos ALTER COLUMN estado SET NOT NULL;
ALTER TABLE pedidos ADD COLUMN IF NOT EXISTS entregado_en TIMESTAMP;
