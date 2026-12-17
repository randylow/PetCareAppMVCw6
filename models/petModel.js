const connection = require('../config/db');

function createPet(ownerId, name, species, breed, age, image, callback) {
  const sql = 'INSERT INTO pets (owner_id, name, species, breed, age, image) VALUES (?, ?, ?, ?, ?, ?)';
  connection.query(sql, [ownerId, name, species, breed, age, image], callback);
}

function getPetsByOwner(ownerId, callback) {
  const sql = 'SELECT * FROM pets WHERE owner_id = ?';
  connection.query(sql, [ownerId], callback);
}

function deletePet(petId, ownerId, callback) {
  if (typeof ownerId === 'function') {
    callback = ownerId;
    ownerId = null;
  }

  const sql = ownerId
    ? 'DELETE FROM pets WHERE id = ? AND owner_id = ?'
    : 'DELETE FROM pets WHERE id = ?';
  const params = ownerId ? [petId, ownerId] : [petId];
  connection.query(sql, params, callback);
}

module.exports = {
  createPet,
  getPetsByOwner,
  deletePet
};
