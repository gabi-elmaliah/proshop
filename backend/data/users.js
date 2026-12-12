import bcrypt from 'bcryptjs';

const users=[
    {
        name: 'Gabby Elmaliah',
        email:'gabbyelmaliah@gmail.com',
        password:bcrypt.hashSync('1QAZ2wsx=@', 10),
        isAdmin:true
    },
    {
        name: 'John Doe',
        email:'john@email.com',
        password:bcrypt.hashSync('123456', 10),
        isAdmin:false
    },
    {
        name: 'jane Doe',
        email:'jane@email.com',
        password:bcrypt.hashSync('123456', 10),
        isAdmin:false
    }
]

export default users;