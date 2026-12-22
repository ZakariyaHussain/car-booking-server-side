const dns = require("dns");
dns.setServers(["1.1.1.1", "8.8.8.8"]);
require('dotenv').config();
const express = require('express');
const cors = require('cors');
const app = express();
const port = process.env.PORT || 3000;
const { MongoClient, ServerApiVersion, ObjectId } = require('mongodb');


//middleware
app.use(cors());
app.use(express.json());


const uri = `mongodb+srv://${process.env.USER_NAME}:${process.env.PASSWORD}@cluster0.pcc1stx.mongodb.net/?retryWrites=true&w=majority&appName=Cluster0`


const client = new MongoClient(uri, {
  serverApi: {
    version: ServerApiVersion.v1,
    strict: true,
    deprecationErrors: true,
  }
});

async function run() {
  try {
    // Connect the client to the server	(optional starting in v4.7)
    //await client.connect();

    const carCollections = client.db("carDB").collection("cars");
    const bookingCollections = client.db("carDB").collection("booking")
    let bookingIndexReady = false;

    //all cars data find in database
    app.get('/cars', async (req, res) => {
      const allCars = await carCollections.find().toArray();
      res.send(allCars);
      //console.log(allCars);
    })


    //single car data find by id for view details
    app.get('/car/:id', async (req, res) => {
      const id = req.params.id;
      const filter = { _id: new ObjectId(id) }
      const result = await carCollections.findOne(filter);
      res.send(result);
    })

    //single car data find by id for login user
    app.get('/my-cars/:email', async (req, res) => {
      const email = req.params.email;
      //const query = { email: email}
      const filter = { email } // if key and value are same no need declare both
      const myCars = await carCollections.find(filter).toArray();
      res.send(myCars);
    })


    //save add-car in database through post request
    app.post('/add-car', async (req, res) => {
      const carsData = req.body
      const bookingCount = carsData.bookingCount
      carsData.bookingCount = parseInt(bookingCount)
      const result = await carCollections.insertOne(carsData);
      //console.log(result);
      res.status(201).send({ message: 'received, thanks' })
    })

    //save booking car in database through post request
    app.post('/booking-car/:carId', async (req, res) => {
      const carId = req.params.carId;
      const { carId: bodyCarId, customerEmail, bookingDate, totalPrice } = req.body || {};

      if (!ObjectId.isValid(carId)) {
        return res.status(400).send({ message: 'Invalid carId in URL.' });
      }
      if (typeof bodyCarId !== 'string' || !ObjectId.isValid(bodyCarId)) {
        return res.status(400).send({ message: 'A valid carId is required in the request body.' });
      }
      if (bodyCarId !== carId) {
        return res.status(400).send({ message: 'Request body carId must match the carId in the URL.' });
      }
      if (typeof customerEmail !== 'string' || !customerEmail.trim()) {
        return res.status(400).send({ message: 'A customerEmail is required.' });
      }
      if (!bookingIndexReady) {
        return res.status(503).send({ message: 'Booking service is not ready. Check the booking collection index and existing duplicate bookings.' });
      }

      const carObjectId = new ObjectId(carId);
      const bookingData = { carId, customerEmail: customerEmail.trim() };
      const session = client.startSession();

      try {
        await session.withTransaction(async () => {
          const car = await carCollections.findOne({ _id: carObjectId }, { session });
          if (!car) {
            const error = new Error('Car not found.');
            error.statusCode = 404;
            throw error;
          }
          bookingData.bookingDate = bookingDate !== undefined ? bookingDate : new Date().toISOString();
          bookingData.totalPrice = totalPrice !== undefined ? totalPrice : car.rentalPrice;
          bookingData.status = 'Confirmed';
          if (typeof car.bookingCount !== 'number' || car.bookingCount <= 0) {
            const error = new Error('No booking slots are available for this car.');
            error.statusCode = 409;
            throw error;
          }

          const existingBooking = await bookingCollections.findOne(
            { carId, customerEmail: bookingData.customerEmail },
            { session }
          );
          if (existingBooking) {
            const error = new Error('This customer has already booked this car.');
            error.statusCode = 409;
            throw error;
          }

          // The condition protects the final slot if another request books concurrently.
          const slotUpdate = await carCollections.updateOne(
            { _id: carObjectId, bookingCount: { $gt: 0 } },
            { $inc: { bookingCount: -1 } },
            { session }
          );
          if (slotUpdate.modifiedCount !== 1) {
            const error = new Error('No booking slots are available for this car.');
            error.statusCode = 409;
            throw error;
          }

          const insertResult = await bookingCollections.insertOne(bookingData, { session });
          bookingData._id = insertResult.insertedId;
        });

        return res.status(201).send({ message: 'Booking created successfully.', booking: bookingData });
      } catch (error) {
        if (error.statusCode) {
          return res.status(error.statusCode).send({ message: error.message });
        }
        if (error.code === 11000) {
          return res.status(409).send({ message: 'This customer has already booked this car.' });
        }
        if (error.code === 20 || /transaction numbers are only allowed|does not support transactions/i.test(error.message || '')) {
          return res.status(503).send({ message: 'Booking requires MongoDB transactions. Use a replica set or sharded cluster deployment.' });
        }
        console.error('Booking creation failed:', error);
        return res.status(500).send({ message: 'Unable to create booking. Please try again.' });
      } finally {
        await session.endSession();
      }
    })

    //get all booking cars by customer email
    app.get('/booking-cars/:email', async (req, res) => {
      const email = req.params.email;
      //const query = { email: email}
      const filter = { customerEmail: email }
      const bookingCars = await bookingCollections.aggregate([
        { $match: filter },
        {
          $addFields: {
            _lookupCarId: {
              $convert: {
                input: '$carId',
                to: 'objectId',
                onError: null,
                onNull: null
              }
            }
          }
        },
        {
          $lookup: {
            from: 'cars',
            let: { carObjectId: '$_lookupCarId' },
            pipeline: [
              { $match: { $expr: { $eq: ['$_id', '$$carObjectId'] } } },
              {
                $project: {
                  _id: 1,
                  photo: 1,
                  carModel: 1,
                  rentalPrice: 1,
                  availability: 1,
                  datePosted: 1,
                  bookingCount: 1
                }
              }
            ],
            as: 'car'
          }
        },
        { $unwind: { path: '$car', preserveNullAndEmptyArrays: true } },
        {
          $set: {
            car: { $ifNull: ['$car', null] },
            bookingDate: { $ifNull: ['$bookingDate', null] },
            totalPrice: { $ifNull: ['$totalPrice', { $ifNull: ['$car.rentalPrice', 0] }] },
            status: { $ifNull: ['$status', 'Confirmed'] }
          }
        },
        { $project: { _lookupCarId: 0 } }
      ]).toArray();
      res.send(bookingCars);
    })

    //cancel booking and restore its available car slot
    app.patch('/booking-cars/:id/cancel', async (req, res) => {
      const id = req.params.id;
      if (!ObjectId.isValid(id)) {
        return res.status(400).send({ message: 'Invalid booking ID.' });
      }

      const bookingObjectId = new ObjectId(id);
      const session = client.startSession();
      try {
        let updatedBooking;
        await session.withTransaction(async () => {
          const booking = await bookingCollections.findOne({ _id: bookingObjectId }, { session });
          if (!booking) {
            const error = new Error('Booking not found.');
            error.statusCode = 404;
            throw error;
          }
          if (booking.status === 'Canceled') {
            const error = new Error('Booking is already canceled.');
            error.statusCode = 400;
            throw error;
          }

          updatedBooking = await bookingCollections.findOneAndUpdate(
            { _id: bookingObjectId, status: { $ne: 'Canceled' } },
            { $set: { status: 'Canceled' } },
            { returnDocument: 'after', session }
          );
          if (!updatedBooking) {
            const error = new Error('Booking is already canceled.');
            error.statusCode = 400;
            throw error;
          }

          if (ObjectId.isValid(booking.carId)) {
            await carCollections.updateOne(
              { _id: new ObjectId(booking.carId) },
              { $inc: { bookingCount: 1 } },
              { session }
            );
          }
        });
        return res.send(updatedBooking);
      } catch (error) {
        if (error.statusCode) {
          return res.status(error.statusCode).send({ message: error.message });
        }
        if (error.code === 20 || /transaction numbers are only allowed|does not support transactions/i.test(error.message || '')) {
          return res.status(503).send({ message: 'Booking cancellation requires MongoDB transactions. Use a replica set or sharded cluster deployment.' });
        }
        console.error('Booking cancellation failed:', error);
        return res.status(500).send({ message: 'Unable to cancel booking. Please try again.' });
      } finally {
        await session.endSession();
      }
    })

    //update a booking's date
    app.patch('/booking-cars/:id/date', async (req, res) => {
      const id = req.params.id;
      const { bookingDate } = req.body || {};
      if (!ObjectId.isValid(id)) {
        return res.status(400).send({ message: 'Invalid booking ID.' });
      }
      if (typeof bookingDate !== 'string' || !bookingDate.trim() || Number.isNaN(Date.parse(bookingDate))) {
        return res.status(400).send({ message: 'A valid bookingDate is required.' });
      }

      try {
        const result = await bookingCollections.findOneAndUpdate(
          { _id: new ObjectId(id) },
          { $set: { bookingDate } },
          { returnDocument: 'after' }
        );
        if (!result) {
          return res.status(404).send({ message: 'Booking not found.' });
        }
        return res.send(result);
      } catch (error) {
        console.error('Booking date update failed:', error);
        return res.status(500).send({ message: 'Unable to update booking date. Please try again.' });
      }
    })


    //update data
    app.put('/car/:id', async (req, res) => {
      const id = req.params.id;
      const filter = { _id: new ObjectId(id) };
      const options = { upsert: true };
      const updatedCar = req.body;
      const updatedDoc = {
        $set: updatedCar
      }
      const result = await carCollections.updateOne(filter, updatedDoc, options);
      res.send(result);
    })

    //delete data
    app.delete('/cars/:id', async (req, res) => {
      const id = req.params.id;
      const query = { _id: new ObjectId(id) }
      const result = await carCollections.deleteOne(query);
      res.send(result);
    })
    // This index makes duplicate prevention safe even for concurrent requests.
    try {
      await bookingCollections.createIndex(
        { carId: 1, customerEmail: 1 },
        {
          unique: true,
          name: 'unique_customer_booking_per_car',
          partialFilterExpression: { customerEmail: { $type: 'string' } }
        }
      );
      bookingIndexReady = true;
    } catch (error) {
      console.error('Could not prepare the booking uniqueness index:', error.message);
    }

    // Send a ping to confirm a successful connection
    //await client.db("admin").command({ ping: 1 });
    //console.log("Pinged your deployment. You successfully connected to MongoDB!");
  } finally {
    // Ensures that the client will close when you finish/error
    //await client.close();
  }
}
run().catch(console.dir);


app.get('/', (req, res) => {
  res.send('Welcome to RideHub server')
})

app.listen(port, () => {
  console.log(`car-booking server is running on port ${port}`);
})
