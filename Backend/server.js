const express = require('express');
const cors = require('cors');
const app = express();
const port = 3000;
const path = require('path');
const multer = require('multer');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
require('dotenv').config();
const { addUser, findByUsername, listUsers } = require('./models/userModel');

app.use(cors());
app.use(express.json());

const fs = require('fs');


const createUploadDirectory = (dir) => { 
    if (!fs.existsSync(dir)) {
        fs.mkdirSync(dir, { recursive: true });
        console.log(`Diretório ${dir} criado automaticamente.`);
    }
};

const fileFilter = (req, file, cb) => {
    if (file.mimetype === 'image/jpeg' || file.mimetype === 'image/png') {
        cb(null, true); 
    } else {
        cb(new Error('Tipo de arquivo inválido. Apenas JPG e PNG são permitidos.'), false);
    }
};

const MAX_FILE_SIZE = 5 * 1024 * 1024;

app.get('/', (req,res) => {
    res.send(('Servidor de upload funcionando'));
});

app.get('/register', (req, res) => {
    return res.json({ users: listUsers() });
});

// Rota de login - gera JWT
app.post('/login', async (req, res) => {
    try {
        const { username, password } = req.body || {};
        if (!username || !password) {
            return res.status(400).json({ message: 'username e password são obrigatórios.' });
        }

        const user = findByUsername(username);
        if (!user) {
            return res.status(401).json({ message: 'Credenciais inválidas.' });
        }

        const match = await bcrypt.compare(password, user.passwordHash);
        if (!match) {
            return res.status(401).json({ message: 'Credenciais inválidas.' });
        }

        const payload = { userId: user.id };
        const token = jwt.sign(payload, process.env.JWT_SECRET || 'defaultsecret', { expiresIn: '1h' });

        return res.status(200).json({ token });
    } catch (err) {
        console.error(err);
        return res.status(500).json({ message: 'Erro interno do servidor.' });
    }
});

// Rota de cadastro
app.post('/register', async (req, res) => {
    try {
        const { username, email, password } = req.body || {};
        if (!username || !email || !password) {
            return res.status(400).json({ message: 'username, email e password são obrigatórios.' });
        }

        const existente = findByUsername(username);
        if (existente) {
            return res.status(400).json({ message: 'Usuário já existe.' });
        }

        const passwordHash = await bcrypt.hash(password, 10);
        const novoUsuario = addUser({ username, email, passwordHash });

        return res.status(201).json({
            message: 'Usuário cadastrado com sucesso.',
            user: { id: novoUsuario.id, username: novoUsuario.username, email: novoUsuario.email }
        });
    } catch (err) {
        console.error(err);
        return res.status(500).json({ message: 'Erro interno do servidor.' });
    }
});

app.listen(port, ()=> {
    console.log(`Servidor esta rodando na porta: ${port}`);
});

// Middleware para verificar token JWT
function verificarToken(req, res, next) {
    const authHeader = req.headers['authorization'] || req.headers['Authorization'];
    if (!authHeader) {
        return res.status(401).json({ message: 'Token ausente.' });
    }

    const parts = authHeader.split(' ');
    if (parts.length !== 2 || parts[0] !== 'Bearer') {
        return res.status(401).json({ message: 'Token mal formatado.' });
    }

    const token = parts[1];
    jwt.verify(token, process.env.JWT_SECRET || 'defaultsecret', (err, decoded) => {
        if (err) {
            return res.status(403).json({ message: 'Token inválido.' });
        }
        req.userId = decoded.userId;
        next();
    });
}

const storage = multer.diskStorage({
    destination: function(req,file,cd){
        const uploadDiretorio = 'uploads/';
        createUploadDirectory(uploadDiretorio);
        cd(null, uploadDiretorio);
    },
    filename: function(req,file,cd){
        cd(null, Date.now() + path.extname(file.originalname));
    }
});

const upload = multer({
    storage: storage,
    fileFilter: fileFilter,
    limits: {
        fileSize: MAX_FILE_SIZE,
        files: 10
    }
});

app.post('/upload', verificarToken, (req, res) => {
    // mostra no console o userId recebido do token (verificarToken)
    console.log('Upload solicitado pelo userId:', req.userId);

    upload.array('meusArquivos', 10)(req, res, function (err) {

        if (err instanceof multer.MulterError) {
            return res.status(400).json({
                message: `Erro do Multer: ${err.code}.`,
                detail: "Verifique o tamanho ou a quantidade de arquivos."
            });
        }

        if (err) {
            return res.status(400).json({ message: err.message });
        }

        if (!req.files || req.files.length === 0) {
            return res.status(400).json({ message: 'Nenhum arquivo enviado' });
        }

        res.json({
            message: `Arquivos enviados com sucesso: ${req.files.map(file => file.filename).join(', ')}`,
            fileCount: req.files.length
        });
    });
});