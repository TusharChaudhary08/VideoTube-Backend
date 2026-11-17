
// The main code with Promise method
const asyncHandler = (requestHandler) => {
 return (req, res, next ) => {
    Promise.resolve(requestHandler(req, res, next )).catch((err)=>next(err))
  } 
};

export { asyncHandler };

// const asynHandler = (fn) => { () => {} } // its called a higher order function a function which accepts another function as parameter
// const asynHandler = (fn) =>  () => {} // it can also be written like this
// const asynHandler = (fn) => async () => {}  // and if we want it to async

// The main code with try catch and async await method
// const asyncHandler = (fn) =>  async (req, res, next) => {
//      try {

//         await fn (req, res, next)

//       } catch (error) {
//        res.status(error.code || 500).json({success:false, message:error.message})
//       }
// }
