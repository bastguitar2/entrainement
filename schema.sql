-- schema.sql - Schéma de base de données pour l'application Secouristes

-- Supprimer les tables existantes (si elles existent)
DROP TABLE IF EXISTS training_participants CASCADE;
DROP TABLE IF EXISTS rc_so_status CASCADE;
DROP TABLE IF EXISTS trainings CASCADE;
DROP TABLE IF EXISTS vehicles CASCADE;
DROP TABLE IF EXISTS rescuers CASCADE;

-- Table des secouristes
CREATE TABLE rescuers (
  id SERIAL PRIMARY KEY,
  name VARCHAR(100) NOT NULL,
  email VARCHAR(255) UNIQUE NOT NULL,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

-- Table des véhicules
CREATE TABLE vehicles (
  id SERIAL PRIMARY KEY,
  name VARCHAR(50) NOT NULL,
  capacity INT NOT NULL,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

-- Table des entraînements
CREATE TABLE trainings (
  id SERIAL PRIMARY KEY,
  date DATE NOT NULL,
  vehicle_id INT NOT NULL,
  activity VARCHAR(100) NOT NULL,
  location VARCHAR(255) NOT NULL,
  commune VARCHAR(100) NOT NULL,
  department VARCHAR(10) NOT NULL,
  exact_location VARCHAR(255),
  use_vehicle BOOLEAN DEFAULT true,
  departure_time TIME NOT NULL DEFAULT '09:00',
  return_time TIME NOT NULL DEFAULT '16:00',
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (vehicle_id) REFERENCES vehicles(id) ON DELETE CASCADE
);

-- Table des participants aux entraînements
CREATE TABLE training_participants (
  id SERIAL PRIMARY KEY,
  training_id INT NOT NULL,
  rescuer_id INT NOT NULL,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (training_id) REFERENCES trainings(id) ON DELETE CASCADE,
  FOREIGN KEY (rescuer_id) REFERENCES rescuers(id) ON DELETE CASCADE,
  UNIQUE(training_id, rescuer_id)
);

-- Table des statuts RC/SO
CREATE TABLE rc_so_status (
  id SERIAL PRIMARY KEY,
  date DATE NOT NULL,
  rescuer_id INT NOT NULL,
  status VARCHAR(10) NOT NULL CHECK (status IN ('RC', 'SO')),
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (rescuer_id) REFERENCES rescuers(id) ON DELETE CASCADE,
  UNIQUE(date, rescuer_id)
);

-- Index pour améliorer les performances
CREATE INDEX idx_trainings_date ON trainings(date);
CREATE INDEX idx_rc_so_date ON rc_so_status(date);
CREATE INDEX idx_training_participants_training ON training_participants(training_id);
CREATE INDEX idx_training_participants_rescuer ON training_participants(rescuer_id);

-- Insertion des véhicules
INSERT INTO vehicles (name, capacity) VALUES
  ('FORD RANGER', 5),
  ('LAND 517', 5),
  ('LAND 413', 5),
  ('ISUZU', 5),
  ('TRAFIC', 9),
  ('DUSTER', 5),
  ('MASTER', 9),
  ('ASTRA', 5),
  ('KANGOO', 2);

-- Insertion des secouristes (classés par ordre alphabétique)
INSERT INTO rescuers (name, email) VALUES
  ('Bruno ALVES', 'bubonjoy@gmail.com'),
  ('Bruno ANTOINE', 'bruns.antoine@gmail.com'),
  ('Julien BLANCHARD', 'amedeblan@gmail.com'),
  ('Antoine BLANCHET', 'antblanchet@gmail.com'),
  ('Elie BOREL', 'elieborel05@gmail.com'),
  ('Guillaume CHARLES', 'guicha05@hotmail.fr'),
  ('Yann CLAUDEPIERRE', 'claudepierreyann@gmail.com'),
  ('Jérôme DARDOULLIER', 'jdardoullier@gmail.com'),
  ('Bastien DUCHATEL', 'bastiend005@hotmail.com'),
  ('Julien DUSSUCHALE', 'juliendussuchale@gmail.com'),
  ('Yann GHESQUIERS', 'ghesquiersyann@gmail.com'),
  ('Philippe GIRARD', 'filgirard06@gmail.com'),
  ('Nicolas GUIRAUD', 'nguiraud1@gmail.com'),
  ('Pierrick KELLER', 'pierrick.keller80@gmail.com'),
  ('Sylvain LOISIER', 'sloisier@gmail.com'),
  ('Jérôme MERCADER', 'jeromemercader@gmail.com'),
  ('Julien MICHON', 'julien05100@gmail.com'),
  ('Frank MUMBER', 'frank.mumber@gmail.com'),
  ('Jérôme PARA', 'parajerome2@gmail.com'),
  ('Bastien BERNARD', 'bastguitar@gmail.com'),
  ('Eric RICHARD', 'ericdanielrichard@gmail.com'),
  ('Manu ROMAIN', 'romain_manu@hotmail.fr'),
  ('Pierre ROY', 'pierremasheer@gmail.com'),
  ('Michael SARRON', 'michael.sarron@gmail.com'),
  ('Pierre SAUGET', 'pierrosauget@gmail.com'),
  ('Serge TARNOWKA', 'serge.tarnowka@gmail.com'),
  ('Fabien VERGNES', 'boitacoucou@hotmail.com');

-- Fonction pour mettre à jour automatiquement updated_at
CREATE OR REPLACE FUNCTION update_updated_at_column()
RETURNS TRIGGER AS $$
BEGIN
  NEW.updated_at = CURRENT_TIMESTAMP;
  RETURN NEW;
END;
$$ language 'plpgsql';

-- Trigger pour mettre à jour updated_at
CREATE TRIGGER update_trainings_updated_at
  BEFORE UPDATE ON trainings
  FOR EACH ROW
  EXECUTE FUNCTION update_updated_at_column();