import mysql from 'mysql2/promise';

const pool = mysql.createPool({
    host: process.env.DB_HOST || 'localhost',
    port: Number(process.env.DB_PORT) || 3306,
    user: process.env.DB_USER || 'root',
    password: process.env.DB_PASSWORD || '',
    database: process.env.DB_NAME || 'futanta_club',
    ...(process.env.DB_SSL === 'true'
        ? { ssl: { rejectUnauthorized: true } }
        : {}),
    waitForConnections: true,
    connectionLimit: 10,
    queueLimit: 0,
    maxIdle: 5,
    idleTimeout: 60_000,
    connectTimeout: 10_000,
    enableKeepAlive: true,
    keepAliveInitialDelay: 0,
});

const BROKEN_CONNECTION_ERRORS = new Set([
    'ECONNRESET',
    'ECONNREFUSED',
    'EPIPE',
    'ETIMEDOUT',
    'PROTOCOL_CONNECTION_LOST',
]);

export const executeQuery = async (queryString, params = []) => {
    let connection;
    try {
        connection = await pool.getConnection();
        const [results] = await connection.execute(queryString, params);
        return results;
    } catch (error) {
        if (connection && (error.fatal || BROKEN_CONNECTION_ERRORS.has(error.code))) {
            connection.destroy();
            connection = null;
        }
        console.error('Error executing query:', error);
        throw error;
    } finally {
        connection?.release();
    }
};

export default pool;
