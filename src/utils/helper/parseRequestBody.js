const bodyParser = require('./bodyParser');

/**
 * Parses either multipart/form-data or JSON request bodies uniformly.
 */
const parseRequestBody = async (request) => {
  if (request.isMultipart && request.isMultipart()) {
    return bodyParser(request);
  }
  return request.body || {};
};

module.exports = parseRequestBody;
