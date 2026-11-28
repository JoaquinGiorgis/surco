-- Surco · esquema Postgres + PostGIS (Neon vía Vercel Marketplace)
-- Idempotente: se puede correr de nuevo sin romper.
CREATE EXTENSION IF NOT EXISTS postgis;

-- Red vial real (OpenStreetMap). surface normalizada: tierra | ripio | asfalto
CREATE TABLE IF NOT EXISTS roads (
  id          bigint PRIMARY KEY,           -- OSM way id
  name        text,
  highway     text NOT NULL,
  surface_raw text,
  surface     text NOT NULL CHECK (surface IN ('tierra','ripio','asfalto')),
  length_km   numeric(8,3) NOT NULL,
  geom        geometry(LineString, 4326) NOT NULL
);
CREATE INDEX IF NOT EXISTS roads_geom_idx ON roads USING gist (geom);

-- Pueblos, acopios, puertos y bases de transporte
CREATE TABLE IF NOT EXISTS places (
  id     text PRIMARY KEY,
  name   text NOT NULL,
  kind   text NOT NULL CHECK (kind IN ('pueblo','acopio','puerto','base')),
  source text NOT NULL,                     -- osm | bcr | manual
  meta   jsonb NOT NULL DEFAULT '{}',
  geom   geometry(Point, 4326) NOT NULL
);
CREATE INDEX IF NOT EXISTS places_geom_idx ON places USING gist (geom);

CREATE TABLE IF NOT EXISTS carriers (
  id       text PRIMARY KEY,
  name     text NOT NULL,
  base_id  text REFERENCES places(id),
  phone    text
);

CREATE TABLE IF NOT EXISTS trucks (
  id          text PRIMARY KEY,
  carrier_id  text NOT NULL REFERENCES carriers(id),
  plate       text NOT NULL,
  driver      text NOT NULL,
  capacity_t  numeric(5,1) NOT NULL DEFAULT 30
);

-- Clientes del transportista (productores). token = link que se manda por WhatsApp
CREATE TABLE IF NOT EXISTS clients (
  id          text PRIMARY KEY,
  carrier_id  text NOT NULL REFERENCES carriers(id),
  producer    text NOT NULL,
  farm        text NOT NULL,
  phone       text,
  token       text UNIQUE NOT NULL
);

CREATE TABLE IF NOT EXISTS lots (
  id              text PRIMARY KEY,
  client_id       text NOT NULL REFERENCES clients(id),
  name            text NOT NULL,
  crop            text NOT NULL,             -- trigo | soja | maiz | girasol
  crop_source     text NOT NULL,             -- inta | satellite | manual
  crop_confidence numeric(3,2),
  hectares        numeric(8,1) NOT NULL,
  yield_t_ha      numeric(4,1) NOT NULL,
  tonnes          numeric(8,1) NOT NULL,
  harvest_ready   date,
  access_road_ids bigint[] NOT NULL DEFAULT '{}',  -- camino del lote al asfalto, en orden
  access_km       numeric(6,2),
  dirt_km         numeric(6,2),
  geom            geometry(Polygon, 4326) NOT NULL
);
CREATE INDEX IF NOT EXISTS lots_geom_idx ON lots USING gist (geom);

-- Pronóstico cacheado por punto (Open-Meteo) para no pegarle en vivo en la demo
CREATE TABLE IF NOT EXISTS weather_days (
  point_id      text NOT NULL,
  date          date NOT NULL,
  rain_mm       numeric(6,1) NOT NULL,
  rain_nino_mm  numeric(6,1) NOT NULL,
  soil_moisture numeric(5,3),
  et0_mm        numeric(5,2),
  gust_kmh      numeric(5,1),
  fetched_at    timestamptz NOT NULL DEFAULT now(),
  geom          geometry(Point, 4326) NOT NULL,
  PRIMARY KEY (point_id, date)
);

-- Salida del motor de transitabilidad (por tramo, día y escenario)
CREATE TABLE IF NOT EXISTS road_status (
  road_id   bigint NOT NULL REFERENCES roads(id),
  date      date NOT NULL,
  scenario  text NOT NULL CHECK (scenario IN ('base','nino')),
  status    text NOT NULL CHECK (status IN ('ok','riesgo','cortado','anegado')),
  rain_mm   numeric(6,1),
  water_cm  numeric(5,1),
  PRIMARY KEY (road_id, date, scenario)
);

CREATE TABLE IF NOT EXISTS pickups (
  id             text PRIMARY KEY,
  lot_id         text NOT NULL REFERENCES lots(id),
  truck_ids      text[] NOT NULL,
  date           date NOT NULL,
  window_from    time NOT NULL,
  window_to      time NOT NULL,
  tonnes         numeric(8,1) NOT NULL,
  destination_id text REFERENCES places(id),
  status         text NOT NULL DEFAULT 'programado',
  moved_by_nino  boolean NOT NULL DEFAULT false,
  reason         text
);

CREATE TABLE IF NOT EXISTS alerts (
  id         text PRIMARY KEY,
  client_id  text REFERENCES clients(id),
  level      text NOT NULL CHECK (level IN ('ok','riesgo','cortado','anegado','info')),
  title      text NOT NULL,
  body       text NOT NULL,
  at         timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS devices (
  client_id  text NOT NULL REFERENCES clients(id),
  apns_token text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (client_id, apns_token)
);
