const fs = require('fs');
const path = require('path');

function logEvent(executor, action, details, isError = false) {
    const timestamp = new Date().toISOString();
    const logMessage = `[${timestamp}] [${isError ? 'ERROR' : 'INFO'}] [${executor}] ${action}: ${details}`;
    
    console.log(logMessage);

    // Optional: Append to file
    // fs.appendFileSync(path.join(__dirname, '../system.log'), logMessage + '\n');
}

function logSecurityEvent(source, action, details) {
    const timestamp = new Date().toISOString();
    const logMessage = `[${timestamp}] [SECURITY] [${source}] ${action}: ${details}`;
    
    console.log('\x1b[33m%s\x1b[0m', logMessage); // Yellow color for security
}

module.exports = { logEvent, logSecurityEvent };
