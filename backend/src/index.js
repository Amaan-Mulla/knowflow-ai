
require("dotenv").config();

const app = require("./app");
const connectDB = require("./db/connectDB");

const PORT = process.env.PORT || 5000;

const startServer = async () => {
    await connectDB();

    app.listen(PORT, () => {
        console.log(`KnowFlow AI server running on port ${PORT}`);
    });
};

startServer();
