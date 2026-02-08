const crypto = require("crypto");

function getIp(req) {
	const r = req._?.req;
	return r?.ip || r?.headers?.["x-forwarded-for"]?.split(",")[0]?.trim() || r?.socket?.remoteAddress || "unknown";
}

function reject(req, status, message) {
	return req.reject(status, message);
}

function sha256(str) { 
	return crypto.createHash('sha256').update(str).digest('hex'); 
}

module.exports = { getIp, reject, sha256 };