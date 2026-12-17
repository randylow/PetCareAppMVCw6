const petModel = require('../models/petModel');

// Add Pet Form
function newPetForm(req, res) {
  res.render('newPet', { session: req.session });
}

// Handle Add Pet Submission
function createPet(req, res) {
  const { pet_name, species, breed, age } = req.body;
  let petImage;

  if (req.file) {
    petImage = req.file.filename; // use uploaded filename
  } else {
    petImage = null;
  }

  const ownerId = req.session.user.id;

  petModel.createPet(ownerId, pet_name, species, breed, age, petImage, (err) => {
    if (err) {
      console.error(err);
      return res.send('Failed to add pet.');
    }
    res.redirect('/journals');
  });
}

function editPetForm(req, res) {
  const petId = req.params.id;
  const ownerId = req.session.user.id;

  petModel.getPetByIdAndOwner(petId, ownerId, (err, results) => {
    if (err) {
      console.error(err);
      return res.send('Error loading pet.');
    }
    if (!results || results.length === 0) {
      return res.status(403).send('You can only edit your own pets.');
    }
    res.render('editPet', { pet: results[0], session: req.session });
  });
}

function updatePet(req, res) {
  const petId = req.params.id;
  const ownerId = req.session.user.id;
  const petName = String(req.body.pet_name || '').trim();
  const age = Number(req.body.age);

  if (!petName || !Number.isInteger(age) || age < 0) {
    return res.status(400).send('Pet name and a valid age are required.');
  }

  petModel.getPetByIdAndOwner(petId, ownerId, (ownerErr, pets) => {
    if (ownerErr) {
      console.error(ownerErr);
      return res.send('Error updating pet.');
    }
    if (!pets || pets.length === 0) {
      return res.status(403).send('You can only edit your own pets.');
    }

    petModel.updatePetNameAndAge(petId, ownerId, petName, age, (err) => {
      if (err) {
        console.error(err);
        return res.send('Error updating pet.');
      }
      res.redirect(`/journals?petId=${petId}`);
    });
  });
}

function deletePet(req, res) {
  const petId = req.params.id;
  const ownerId = req.session.user.id;

  petModel.deletePet(petId, ownerId, (err, result) => {
    if (err) {
      console.error(err);
      return res.send('Error deleting pet.');
    }
    if (!result || result.affectedRows === 0) {
      return res.status(403).send('You can only delete your own pets.');
    }
    res.redirect('/journals');
  });
}

module.exports = { newPetForm, createPet, editPetForm, updatePet, deletePet };
