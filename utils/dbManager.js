const fs = require('fs'); 
const fsp = require('fs').promises; 
const path = require('path');
const archiver = require('archiver');

const dataDir = path.join(__dirname, '..', 'data');
const backupDir = path.join(__dirname, '..', 'backups');

async function ensureDirs() {
    await fsp.mkdir(dataDir, { recursive: true }); 
    await fsp.mkdir(backupDir, { recursive: true });
}

async function loadData(filename) {
    await ensureDirs(); 
    const filePath = path.join(dataDir, `${filename}.json`);
    try {
        const data = await fsp.readFile(filePath, 'utf8');
        return JSON.parse(data);
    } catch (error) {
        if (error.code === 'ENOENT' || error.message.includes('Unexpected end of JSON input')) {
            return [];
        }
        console.error(`Erro ao ler arquivo ${filename}.json:`, error.message);
        return [];
    }
}

async function saveData(filename, data) {
    await ensureDirs(); 
    const filePath = path.join(dataDir, `${filename}.json`);
    try {
        await fsp.writeFile(filePath, JSON.stringify(data, null, 2), 'utf8');
    } catch (error) {
        console.error(`Erro ao salvar arquivo ${filename}.json:`, error.message);
    }
}

async function createFullBackup() {
    await ensureDirs();
    const backupFileName = `backup_${new Date().toISOString().replace(/:/g, '-')}.zip`;
    const outputPath = path.join(backupDir, backupFileName);
    const output = fs.createWriteStream(outputPath);
    const archive = archiver('zip', { zlib: { level: 9 } });

    return new Promise((resolve, reject) => {
        output.on('close', () => {
            console.log(`Backup criado: ${archive.pointer()} total bytes`);
            resolve(outputPath);
        });
        archive.on('error', (err) => reject(err));

        archive.pipe(output);
        archive.directory(dataDir, 'data');
        archive.finalize();
    });
}

async function clearAllData() {
    await ensureDirs(); 
    await saveData('users', []);
    await saveData('products', []);
    await saveData('keys', []);
}

module.exports = { loadData, saveData, createFullBackup, clearAllData };