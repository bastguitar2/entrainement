// server.js - Backend Node.js/Express pour l'application Secouristes
const express = require('express');
const cors = require('cors');
const { Pool } = require('pg');
require('dotenv').config();

const app = express();
const port = process.env.PORT || 3000;

// Configuration PostgreSQL
const pool = new Pool({
  connectionString: process.env.DATABASE_URL,
  ssl: process.env.NODE_ENV === 'production' ? { rejectUnauthorized: false } : false
});

// Middleware
app.use(cors());
app.use(express.json());

// ==================== RESCUERS ====================

// Obtenir tous les secouristes
app.get('/api/rescuers', async (req, res) => {
  try {
    const result = await pool.query('SELECT * FROM rescuers ORDER BY name');
    res.json(result.rows);
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Erreur serveur' });
  }
});

// Obtenir un secouriste par email (authentification)
app.get('/api/rescuers/by-email/:email', async (req, res) => {
  try {
    const { email } = req.params;
    const result = await pool.query('SELECT * FROM rescuers WHERE email = $1', [email]);
    
    if (result.rows.length === 0) {
      return res.status(404).json({ error: 'Secouriste non trouvé' });
    }
    
    res.json(result.rows[0]);
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Erreur serveur' });
  }
});

// ==================== TRAININGS ====================

// Obtenir les entraînements pour une période (2 mois max)
app.get('/api/trainings', async (req, res) => {
  try {
    const { startDate, endDate } = req.query;
    
    const query = `
      SELECT t.*, 
             v.name as vehicle_name, 
             v.capacity as vehicle_capacity,
             json_agg(
               json_build_object(
                 'id', r.id, 
                 'name', r.name, 
                 'email', r.email
               )
             ) FILTER (WHERE r.id IS NOT NULL) as participants
      FROM trainings t
      LEFT JOIN vehicles v ON t.vehicle_id = v.id
      LEFT JOIN training_participants tp ON t.id = tp.training_id
      LEFT JOIN rescuers r ON tp.rescuer_id = r.id
      WHERE t.date >= $1 AND t.date <= $2
      GROUP BY t.id, v.name, v.capacity
      ORDER BY t.date, t.id
    `;
    
    const result = await pool.query(query, [startDate, endDate]);
    res.json(result.rows);
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Erreur serveur' });
  }
});

// Créer un entraînement
app.post('/api/trainings', async (req, res) => {
  const client = await pool.connect();
  
  try {
    await client.query('BEGIN');
    
    const {
      date,
      vehicleId,
      activity,
      location,
      commune,
      department,
      exactLocation,
      useVehicle,
      departureTime,
      returnTime,
      participants
    } = req.body;
    
    // Vérifier que les participants ne sont pas déjà inscrits ailleurs ce jour-là
    for (const participant of participants) {
      const checkQuery = `
        SELECT COUNT(*) as count
        FROM (
          SELECT rescuer_id FROM training_participants tp
          JOIN trainings t ON tp.training_id = t.id
          WHERE t.date = $1 AND tp.rescuer_id = $2
          UNION
          SELECT rescuer_id FROM rc_so_status
          WHERE date = $1 AND rescuer_id = $2
        ) as combined
      `;
      
      const checkResult = await client.query(checkQuery, [date, participant.id]);
      
      if (parseInt(checkResult.rows[0].count) > 0) {
        await client.query('ROLLBACK');
        return res.status(400).json({ 
          error: `${participant.name} est déjà inscrit ailleurs ce jour-là` 
        });
      }
    }
    
    // Créer l'entraînement
    const insertTraining = `
      INSERT INTO trainings (
        date, vehicle_id, activity, location, commune, department, 
        exact_location, use_vehicle, departure_time, return_time
      )
      VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)
      RETURNING *
    `;
    
    const trainingResult = await client.query(insertTraining, [
      date, vehicleId, activity, location, commune, department,
      exactLocation || null, useVehicle, departureTime, returnTime
    ]);
    
    const trainingId = trainingResult.rows[0].id;
    
    // Ajouter les participants
    for (const participant of participants) {
      await client.query(
        'INSERT INTO training_participants (training_id, rescuer_id) VALUES ($1, $2)',
        [trainingId, participant.id]
      );
    }
    
    await client.query('COMMIT');
    
    // Récupérer l'entraînement complet avec participants
    const fullTraining = await pool.query(`
      SELECT t.*, 
             v.name as vehicle_name, 
             v.capacity as vehicle_capacity,
             json_agg(
               json_build_object(
                 'id', r.id, 
                 'name', r.name, 
                 'email', r.email
               )
             ) as participants
      FROM trainings t
      LEFT JOIN vehicles v ON t.vehicle_id = v.id
      LEFT JOIN training_participants tp ON t.id = tp.training_id
      LEFT JOIN rescuers r ON tp.rescuer_id = r.id
      WHERE t.id = $1
      GROUP BY t.id, v.name, v.capacity
    `, [trainingId]);
    
    res.status(201).json(fullTraining.rows[0]);
  } catch (err) {
    await client.query('ROLLBACK');
    console.error(err);
    res.status(500).json({ error: 'Erreur serveur' });
  } finally {
    client.release();
  }
});

// Modifier un entraînement
app.put('/api/trainings/:id', async (req, res) => {
  try {
    const { id } = req.params;
    const {
      activity,
      location,
      commune,
      department,
      exactLocation,
      useVehicle,
      departureTime,
      returnTime
    } = req.body;
    
    const query = `
      UPDATE trainings
      SET activity = $1, location = $2, commune = $3, department = $4,
          exact_location = $5, use_vehicle = $6, departure_time = $7, return_time = $8
      WHERE id = $9
      RETURNING *
    `;
    
    const result = await pool.query(query, [
      activity, location, commune, department, exactLocation,
      useVehicle, departureTime, returnTime, id
    ]);
    
    if (result.rows.length === 0) {
      return res.status(404).json({ error: 'Entraînement non trouvé' });
    }
    
    res.json(result.rows[0]);
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Erreur serveur' });
  }
});

// Supprimer un entraînement
app.delete('/api/trainings/:id', async (req, res) => {
  const client = await pool.connect();
  
  try {
    await client.query('BEGIN');
    
    const { id } = req.params;
    
    // Supprimer les participants
    await client.query('DELETE FROM training_participants WHERE training_id = $1', [id]);
    
    // Supprimer l'entraînement
    const result = await client.query('DELETE FROM trainings WHERE id = $1 RETURNING *', [id]);
    
    if (result.rows.length === 0) {
      await client.query('ROLLBACK');
      return res.status(404).json({ error: 'Entraînement non trouvé' });
    }
    
    await client.query('COMMIT');
    res.json({ message: 'Entraînement supprimé', id });
  } catch (err) {
    await client.query('ROLLBACK');
    console.error(err);
    res.status(500).json({ error: 'Erreur serveur' });
  } finally {
    client.release();
  }
});

// Ajouter un participant à un entraînement
app.post('/api/trainings/:id/participants', async (req, res) => {
  const client = await pool.connect();
  
  try {
    await client.query('BEGIN');
    
    const { id } = req.params;
    const { rescuerId } = req.body;
    
    // Vérifier que l'entraînement existe
    const trainingCheck = await client.query('SELECT * FROM trainings WHERE id = $1', [id]);
    if (trainingCheck.rows.length === 0) {
      await client.query('ROLLBACK');
      return res.status(404).json({ error: 'Entraînement non trouvé' });
    }
    
    const training = trainingCheck.rows[0];
    
    // Vérifier la capacité
    const countCheck = await client.query(
      'SELECT COUNT(*) as count FROM training_participants WHERE training_id = $1',
      [id]
    );
    
    const vehicleCheck = await client.query('SELECT capacity FROM vehicles WHERE id = $1', [training.vehicle_id]);
    
    if (parseInt(countCheck.rows[0].count) >= vehicleCheck.rows[0].capacity) {
      await client.query('ROLLBACK');
      return res.status(400).json({ error: 'Capacité maximale atteinte' });
    }
    
    // Vérifier que le secouriste n'est pas déjà inscrit ailleurs ce jour-là
    const alreadyRegistered = await client.query(`
      SELECT COUNT(*) as count
      FROM (
        SELECT rescuer_id FROM training_participants tp
        JOIN trainings t ON tp.training_id = t.id
        WHERE t.date = $1 AND tp.rescuer_id = $2
        UNION
        SELECT rescuer_id FROM rc_so_status
        WHERE date = $1 AND rescuer_id = $2
      ) as combined
    `, [training.date, rescuerId]);
    
    if (parseInt(alreadyRegistered.rows[0].count) > 0) {
      await client.query('ROLLBACK');
      return res.status(400).json({ error: 'Secouriste déjà inscrit ailleurs ce jour-là' });
    }
    
    // Ajouter le participant
    await client.query(
      'INSERT INTO training_participants (training_id, rescuer_id) VALUES ($1, $2)',
      [id, rescuerId]
    );
    
    await client.query('COMMIT');
    res.json({ message: 'Participant ajouté' });
  } catch (err) {
    await client.query('ROLLBACK');
    console.error(err);
    res.status(500).json({ error: 'Erreur serveur' });
  } finally {
    client.release();
  }
});

// Retirer un participant d'un entraînement
app.delete('/api/trainings/:id/participants/:rescuerId', async (req, res) => {
  try {
    const { id, rescuerId } = req.params;
    
    const result = await pool.query(
      'DELETE FROM training_participants WHERE training_id = $1 AND rescuer_id = $2 RETURNING *',
      [id, rescuerId]
    );
    
    if (result.rows.length === 0) {
      return res.status(404).json({ error: 'Participant non trouvé' });
    }
    
    res.json({ message: 'Participant retiré' });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Erreur serveur' });
  }
});

// ==================== RC/SO STATUS ====================

// Obtenir les statuts RC/SO pour une période
app.get('/api/rc-so', async (req, res) => {
  try {
    const { startDate, endDate } = req.query;
    
    const query = `
      SELECT rcs.*, r.name, r.email
      FROM rc_so_status rcs
      JOIN rescuers r ON rcs.rescuer_id = r.id
      WHERE rcs.date >= $1 AND rcs.date <= $2
      ORDER BY rcs.date, r.name
    `;
    
    const result = await pool.query(query, [startDate, endDate]);
    res.json(result.rows);
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Erreur serveur' });
  }
});

// Ajouter un statut RC/SO
app.post('/api/rc-so', async (req, res) => {
  const client = await pool.connect();
  
  try {
    await client.query('BEGIN');
    
    const { date, rescuerId, status } = req.body;
    
    // Vérifier que le secouriste n'est pas déjà inscrit ailleurs
    const checkQuery = `
      SELECT COUNT(*) as count
      FROM (
        SELECT rescuer_id FROM training_participants tp
        JOIN trainings t ON tp.training_id = t.id
        WHERE t.date = $1 AND tp.rescuer_id = $2
        UNION
        SELECT rescuer_id FROM rc_so_status
        WHERE date = $1 AND rescuer_id = $2
      ) as combined
    `;
    
    const checkResult = await client.query(checkQuery, [date, rescuerId]);
    
    if (parseInt(checkResult.rows[0].count) > 0) {
      await client.query('ROLLBACK');
      return res.status(400).json({ error: 'Secouriste déjà inscrit ce jour-là' });
    }
    
    const result = await client.query(
      'INSERT INTO rc_so_status (date, rescuer_id, status) VALUES ($1, $2, $3) RETURNING *',
      [date, rescuerId, status]
    );
    
    await client.query('COMMIT');
    res.status(201).json(result.rows[0]);
  } catch (err) {
    await client.query('ROLLBACK');
    console.error(err);
    res.status(500).json({ error: 'Erreur serveur' });
  } finally {
    client.release();
  }
});

// Supprimer un statut RC/SO
app.delete('/api/rc-so/:id', async (req, res) => {
  try {
    const { id } = req.params;
    
    const result = await pool.query('DELETE FROM rc_so_status WHERE id = $1 RETURNING *', [id]);
    
    if (result.rows.length === 0) {
      return res.status(404).json({ error: 'Statut non trouvé' });
    }
    
    res.json({ message: 'Statut supprimé' });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Erreur serveur' });
  }
});

// ==================== CLEANUP ====================

// Nettoyer les entraînements de plus de 2 mois (à exécuter périodiquement)
app.post('/api/cleanup', async (req, res) => {
  const client = await pool.connect();
  
  try {
    await client.query('BEGIN');
    
    const twoMonthsAgo = new Date();
    twoMonthsAgo.setMonth(twoMonthsAgo.getMonth() - 2);
    const dateStr = twoMonthsAgo.toISOString().split('T')[0];
    
    // Supprimer les participants des vieux entraînements
    await client.query(`
      DELETE FROM training_participants 
      WHERE training_id IN (
        SELECT id FROM trainings WHERE date < $1
      )
    `, [dateStr]);
    
    // Supprimer les vieux entraînements
    const trainingsResult = await client.query(
      'DELETE FROM trainings WHERE date < $1 RETURNING id',
      [dateStr]
    );
    
    // Supprimer les vieux statuts RC/SO
    const rcSoResult = await client.query(
      'DELETE FROM rc_so_status WHERE date < $1 RETURNING id',
      [dateStr]
    );
    
    await client.query('COMMIT');
    
    res.json({
      message: 'Nettoyage effectué',
      trainingsDeleted: trainingsResult.rows.length,
      rcSoDeleted: rcSoResult.rows.length
    });
  } catch (err) {
    await client.query('ROLLBACK');
    console.error(err);
    res.status(500).json({ error: 'Erreur serveur' });
  } finally {
    client.release();
  }
});

// ==================== VEHICLES ====================

// Obtenir tous les véhicules
app.get('/api/vehicles', async (req, res) => {
  try {
    const result = await pool.query('SELECT * FROM vehicles ORDER BY name');
    res.json(result.rows);
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Erreur serveur' });
  }
});

// Démarrer le serveur
app.listen(port, () => {
  console.log(`🚀 Serveur démarré sur le port ${port}`);
});

module.exports = app;