require('dotenv').config();
const express = require('express');
const cors = require('cors');
const app = express();
const port = process.env.PORT || 3000;
const { MongoClient, ServerApiVersion } = require('mongodb');


//middleware
app.use(cors());
app.use(express.json());

const client = new MongoClient(process.env.MONGODB_URI, {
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

    app.get('/cars', async(req, res) =>{
        const allCars = await carCollections.find().toArray();
        res.send(allCars);
        console.log(allCars);
    })

    //save add-car in database through post request
    app.post('/add_car', async(req, res) =>{
        const carsData = req.body
        const result = await carCollections.insertOne(carsData);
        console.log(result);
        res.status(201).send({message: 'received, thanks'})
    })

    // Send a ping to confirm a successful connection
    await client.db("admin").command({ ping: 1 });
    console.log("Pinged your deployment. You successfully connected to MongoDB!");
  } finally {
    // Ensures that the client will close when you finish/error
    //await client.close();
  }
}
run().catch(console.dir);


app.get('/', (req, res) =>{
    res.send('Welcome to RideHub server')
})

app.listen(port, () => {
    console.log(`car-booking server is running on port ${port}`);
})