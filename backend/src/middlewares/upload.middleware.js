const multer = require("multer");
const path = require("path");
const crypto = require("crypto");

// Configure where uploaded files are stored
const storage = multer.diskStorage({

    destination: function (req, file, cb) {
        cb(null, "public/temp");
    },

    filename: function (req, file, cb) {
        const uniqueName =
            crypto.randomUUID() + path.extname(file.originalname);

        cb(null, uniqueName);
    }
});

// Allow only PDF files
const fileFilter = (req, file, cb) => {

    if (file.mimetype === "application/pdf") {
        cb(null, true);
    } else {
        cb(new Error("Only PDF files are allowed"), false);
    }
};

// Configure Multer
const upload = multer({
    storage: storage,
    fileFilter: fileFilter,
    limits: {
        fileSize: 10 * 1024 * 1024
    }
});

module.exports = upload;