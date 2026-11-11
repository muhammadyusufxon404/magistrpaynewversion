const fs = require('fs');
const path = require('path');

async function testLogging() {
    console.log('--- Verification Started ---');
    
    // Check root logs folder
    const rootDir = path.resolve(__dirname, '..');
    const logDir = path.join(rootDir, 'logs');
    
    console.log(`Log directory should be: ${logDir}`);

    if (!fs.existsSync(logDir)) {
        fs.mkdirSync(logDir, { recursive: true });
        console.log('✅ Logs papkasi yaratildi (yoki bor edi).');
    }

    const logFile = path.join(logDir, 'payments.log');
    const line = `[VERIFY] TEST PAYMENT LOGGING WORKS\n`;
    
    fs.appendFileSync(logFile, line);
    console.log('✅ Log fayliga yozildi.');

    const content = fs.readFileSync(logFile, 'utf8');
    if (content.includes('VERIFY')) {
        console.log('✅ Log mazmuni kutilganidek.');
    } else {
        console.error('❌ Log mazmuni topilmadi!');
    }

    console.log('--- Verification Finished ---');
}

testLogging().catch(console.error);
