const moment = require('moment-timezone');

const TIMEZONE = process.env.TIMEZONE || 'America/Sao_Paulo'; 

function getCurrentTimeBrasilia() {
    return moment().tz(TIMEZONE);
}

function getDaysRemaining(expirationDateISO) {
    const now = getCurrentTimeBrasilia();
    const expiration = moment(expirationDateISO).tz(TIMEZONE);

    if (expiration.isBefore(now)) {
        return 0; 
    }

    
  
    const diffDays = expiration.diff(now, 'days') + 1; 
    return diffDays;
}


function calculateExpirationDate(days) {
    return getCurrentTimeBrasilia().add(days, 'days').toISOString();
}

module.exports = {
    getCurrentTimeBrasilia,
    getDaysRemaining,
    calculateExpirationDate
};