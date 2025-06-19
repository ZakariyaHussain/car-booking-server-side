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
      const id = req.params.carId;
      const bookingData = req.body;
      //console.log(bookingData);
      const result = await bookingCollections.insertOne(bookingData);
      if (result.acknowledged) {
        await carCollections.updateOne({ _id: new ObjectId(id) },
          {
            $inc: {
              bookingCount: -1,
            }
          })
      }
      res.status(201).send({ result })
    })

    //get all booking cars by customer email
    app.get('/booking-cars/:email', async (req, res) => {
      const email = req.params.email;
      //const query = { email: email}
      const filter = { customerEmail: email } 
      const bookingCars = await bookingCollections.find(filter).toArray();

      // for(const bookingCar of bookingCars){
      //   const bookingId = bookingCar.carId;
      //   const allBookingCars = await bookingCollections.findOne({
      //     _id: new ObjectId(bookingId),
      //   })
      //   bookingCar.photo = allBookingCars.photo
      //   bookingCar.carModel = allBookingCars.carModel
      //   bookingCar.datePosted = allBookingCars.datePosted
      //   bookingCar.rentalPrice = allBookingCars.rentalPrice
      //   bookingCar.availability = allBookingCars.availability
      // }
      res.send(bookingCars);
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
    // Send a ping to confirm a successful connection
    await client.db("admin").command({ ping: 1 });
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
  //console.log(`car-booking server is running on port ${port}`);
})